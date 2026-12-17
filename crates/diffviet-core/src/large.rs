//! Very large text files (feature 67): streaming line reads, per-line
//! hashing, and a deadline-bounded diff over line hashes.
//!
//! The file content itself is never fully loaded: we stream it once with a
//! `BufReader`, keep one `u64` hash per line (8 bytes/line, so a 10M-line
//! file costs ~80 MB of hashes instead of its full text), and diff the two
//! hash slices with `similar`'s Myers implementation under a deadline.
//! If the deadline is hit, `similar` falls back to an approximation, so
//! the statistics degrade gracefully instead of hanging.
//!
//! Note on mmap: memory-mapping was considered and deliberately not used —
//! it needs an extra dependency and unsafe code, and streaming reads are
//! already bounded-memory. Revisit only if profiling shows read overhead
//! dominates.

use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde::Serialize;
use similar::{capture_diff_slices_deadline, Algorithm, DiffOp};

use crate::error::{CoreError, Result};
use crate::hash::hash_line;

/// Default deadline for a large-file diff.
pub const DEFAULT_DEADLINE: Duration = Duration::from_secs(10);

/// Which stage of a large-file diff a [`LargeProgress`] update belongs to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LargePhase {
    ReadingLeft,
    ReadingRight,
    Diffing,
    Done,
}

/// Progress snapshot for a large-file operation (feature 67). Emitted by
/// the desktop shell as a Tauri event so the UI can show a progress bar
/// and offer cancel; `total_bytes` is 0 when the size is unknown.
#[derive(Debug, Clone, Serialize)]
pub struct LargeProgress {
    pub phase: LargePhase,
    /// Bytes consumed from the current file so far (both files combined
    /// once the right file starts).
    pub bytes_read: u64,
    /// Combined size of both files, when known.
    pub total_bytes: u64,
    /// Lines hashed so far in the current file.
    pub lines: usize,
}

impl LargeProgress {
    /// Completion fraction in `0.0..=1.0`; `None` when total is unknown.
    pub fn fraction(&self) -> Option<f64> {
        if self.total_bytes == 0 {
            None
        } else {
            Some((self.bytes_read as f64 / self.total_bytes as f64).clamp(0.0, 1.0))
        }
    }
}

/// How often (in lines) the streaming reader checks the cancel flag and
/// reports progress. Small enough to feel responsive, large enough that
/// the atomic load / callback cost is negligible.
const PROGRESS_EVERY_LINES: usize = 8192;

/// Stream a file line by line, returning one hash per line.
/// Line terminators (`\n`, `\r\n`) are stripped before hashing so the same
/// content with different line endings hashes identically.
pub fn hash_lines_streaming(path: &Path) -> Result<Vec<u64>> {
    hash_lines_streaming_with_progress(
        path,
        LargePhase::ReadingLeft,
        0,
        0,
        &AtomicBool::new(false),
        &mut |_| {},
    )
}

/// [`hash_lines_streaming`] with progress reporting and cooperative
/// cancellation: when `cancel` becomes true the read stops at the next
/// chunk boundary and returns [`CoreError::Cancelled`], discarding the
/// partial hashes. `bytes_offset`/`total_bytes` let a two-file caller
/// report one combined progress bar.
pub fn hash_lines_streaming_with_progress(
    path: &Path,
    phase: LargePhase,
    bytes_offset: u64,
    total_bytes: u64,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(LargeProgress),
) -> Result<Vec<u64>> {
    let file = File::open(path).map_err(|e| CoreError::io(path, e))?;
    let mut reader = BufReader::with_capacity(256 * 1024, file);
    let mut hashes = Vec::new();
    let mut line = String::new();
    let mut bytes_read: u64 = 0;
    loop {
        line.clear();
        let n = reader
            .read_line(&mut line)
            .map_err(|e| CoreError::io(path, e))?;
        if n == 0 {
            break;
        }
        bytes_read += n as u64;
        hashes.push(hash_line(strip_line_ending(&line)));
        if hashes.len() % PROGRESS_EVERY_LINES == 0 {
            if cancel.load(Ordering::Relaxed) {
                return Err(CoreError::Cancelled);
            }
            on_progress(LargeProgress {
                phase,
                bytes_read: bytes_offset + bytes_read,
                total_bytes,
                lines: hashes.len(),
            });
        }
    }
    if cancel.load(Ordering::Relaxed) {
        return Err(CoreError::Cancelled);
    }
    on_progress(LargeProgress {
        phase,
        bytes_read: bytes_offset + bytes_read,
        total_bytes,
        lines: hashes.len(),
    });
    Ok(hashes)
}

/// Stream a file into owned lines (terminators stripped). For merge3 of
/// large files where the actual text is needed; still avoids holding the
/// raw bytes plus a decoded copy at the same time.
pub fn read_lines_streaming(path: &Path) -> Result<Vec<String>> {
    let file = File::open(path).map_err(|e| CoreError::io(path, e))?;
    let mut reader = BufReader::with_capacity(256 * 1024, file);
    let mut lines = Vec::new();
    let mut line = String::new();
    loop {
        line.clear();
        let n = reader
            .read_line(&mut line)
            .map_err(|e| CoreError::io(path, e))?;
        if n == 0 {
            break;
        }
        lines.push(strip_line_ending(&line).to_string());
    }
    Ok(lines)
}

/// One window of lines from a large file (feature 67 preview): the UI
/// pages through a huge file chunk by chunk instead of loading it whole.
#[derive(Debug, Clone, Serialize)]
pub struct LineChunk {
    /// 0-based index of the first returned line.
    pub start_line: usize,
    pub lines: Vec<String>,
    /// True when at least one more line exists after this chunk.
    pub has_more: bool,
}

/// Read at most `max_lines` lines starting at 0-based `start_line`,
/// streaming (skipped lines are read and discarded, never stored).
/// `max_lines` is clamped to `1..=10_000` so a caller cannot ask the
/// shell to materialise an unbounded chunk.
pub fn read_lines_range(path: &Path, start_line: usize, max_lines: usize) -> Result<LineChunk> {
    let max_lines = max_lines.clamp(1, 10_000);
    let file = File::open(path).map_err(|e| CoreError::io(path, e))?;
    let mut reader = BufReader::with_capacity(256 * 1024, file);
    let mut line = String::new();
    let mut index = 0usize;
    let mut lines = Vec::new();
    let mut has_more = false;
    loop {
        line.clear();
        let n = reader
            .read_line(&mut line)
            .map_err(|e| CoreError::io(path, e))?;
        if n == 0 {
            break;
        }
        if index >= start_line {
            if lines.len() < max_lines {
                lines.push(strip_line_ending(&line).to_string());
            } else {
                has_more = true;
                break;
            }
        }
        index += 1;
    }
    Ok(LineChunk {
        start_line,
        lines,
        has_more,
    })
}

pub(crate) fn strip_line_ending(line: &str) -> &str {
    let line = line.strip_suffix('\n').unwrap_or(line);
    line.strip_suffix('\r').unwrap_or(line)
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct LargeDiffStats {
    pub left_lines: usize,
    pub right_lines: usize,
    pub added_lines: usize,
    pub removed_lines: usize,
    pub unchanged_lines: usize,
    /// 1.0 = identical, 0.0 = nothing in common (Dice coefficient).
    pub similarity: f64,
    /// True when the diff hit its deadline and statistics are approximate.
    pub deadline_exceeded: bool,
    pub elapsed_ms: u128,
}

impl LargeDiffStats {
    pub fn is_identical(&self) -> bool {
        self.added_lines == 0 && self.removed_lines == 0
    }
}

/// Diff two (potentially huge) text files by streaming line hashes.
/// `deadline` bounds only the diff algorithm, not the file reads.
pub fn diff_large_files(left: &Path, right: &Path, deadline: Duration) -> Result<LargeDiffStats> {
    diff_large_files_with_progress(left, right, deadline, &AtomicBool::new(false), &mut |_| {})
}

/// [`diff_large_files`] with combined progress reporting and cooperative
/// cancellation (feature 67 desktop UI: progress bar + cancel button).
/// Cancellation is checked between read chunks and before the diff
/// algorithm starts; the algorithm itself is bounded by `deadline`.
pub fn diff_large_files_with_progress(
    left: &Path,
    right: &Path,
    deadline: Duration,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(LargeProgress),
) -> Result<LargeDiffStats> {
    let started = Instant::now();
    let left_size = std::fs::metadata(left).map(|m| m.len()).unwrap_or(0);
    let right_size = std::fs::metadata(right).map(|m| m.len()).unwrap_or(0);
    let total_bytes = left_size + right_size;
    let left_hashes = hash_lines_streaming_with_progress(
        left,
        LargePhase::ReadingLeft,
        0,
        total_bytes,
        cancel,
        on_progress,
    )?;
    let right_hashes = hash_lines_streaming_with_progress(
        right,
        LargePhase::ReadingRight,
        left_size,
        total_bytes,
        cancel,
        on_progress,
    )?;
    if cancel.load(Ordering::Relaxed) {
        return Err(CoreError::Cancelled);
    }
    on_progress(LargeProgress {
        phase: LargePhase::Diffing,
        bytes_read: total_bytes,
        total_bytes,
        lines: left_hashes.len() + right_hashes.len(),
    });
    let mut stats = diff_line_hashes(&left_hashes, &right_hashes, deadline);
    stats.elapsed_ms = started.elapsed().as_millis();
    on_progress(LargeProgress {
        phase: LargePhase::Done,
        bytes_read: total_bytes,
        total_bytes,
        lines: left_hashes.len() + right_hashes.len(),
    });
    Ok(stats)
}

/// Diff two slices of line hashes under a deadline. Split out so callers
/// (and the benchmark) can reuse already-computed hashes.
pub fn diff_line_hashes(
    left_hashes: &[u64],
    right_hashes: &[u64],
    deadline: Duration,
) -> LargeDiffStats {
    let started = Instant::now();
    let ops = capture_diff_slices_deadline(
        Algorithm::Myers,
        left_hashes,
        right_hashes,
        Some(Instant::now() + deadline),
    );
    let mut stats = LargeDiffStats {
        left_lines: left_hashes.len(),
        right_lines: right_hashes.len(),
        // If we return noticeably past the deadline, the algorithm bailed
        // into its approximation path.
        deadline_exceeded: started.elapsed() >= deadline,
        ..Default::default()
    };
    for op in &ops {
        match *op {
            DiffOp::Equal { len, .. } => stats.unchanged_lines += len,
            DiffOp::Delete { old_len, .. } => stats.removed_lines += old_len,
            DiffOp::Insert { new_len, .. } => stats.added_lines += new_len,
            DiffOp::Replace {
                old_len, new_len, ..
            } => {
                stats.removed_lines += old_len;
                stats.added_lines += new_len;
            }
        }
    }
    let total = stats.left_lines + stats.right_lines;
    stats.similarity = if total == 0 {
        1.0
    } else {
        (2 * stats.unchanged_lines) as f64 / total as f64
    };
    stats.elapsed_ms = started.elapsed().as_millis();
    stats
}
