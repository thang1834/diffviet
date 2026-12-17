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
use std::time::{Duration, Instant};

use serde::Serialize;
use similar::{capture_diff_slices_deadline, Algorithm, DiffOp};

use crate::error::{CoreError, Result};
use crate::hash::hash_line;

/// Default deadline for a large-file diff.
pub const DEFAULT_DEADLINE: Duration = Duration::from_secs(10);

/// Stream a file line by line, returning one hash per line.
/// Line terminators (`\n`, `\r\n`) are stripped before hashing so the same
/// content with different line endings hashes identically.
pub fn hash_lines_streaming(path: &Path) -> Result<Vec<u64>> {
    let file = File::open(path).map_err(|e| CoreError::io(path, e))?;
    let mut reader = BufReader::with_capacity(256 * 1024, file);
    let mut hashes = Vec::new();
    let mut line = String::new();
    loop {
        line.clear();
        let n = reader
            .read_line(&mut line)
            .map_err(|e| CoreError::io(path, e))?;
        if n == 0 {
            break;
        }
        hashes.push(hash_line(strip_line_ending(&line)));
    }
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
    let started = Instant::now();
    let left_hashes = hash_lines_streaming(left)?;
    let right_hashes = hash_lines_streaming(right)?;
    let mut stats = diff_line_hashes(&left_hashes, &right_hashes, deadline);
    stats.elapsed_ms = started.elapsed().as_millis();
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
