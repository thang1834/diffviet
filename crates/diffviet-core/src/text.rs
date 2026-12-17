//! Line-oriented text diff producing unified-diff output.
//!
//! Comparison runs over normalized line keys (optional whitespace/case
//! folding) while the output always shows the original lines, so
//! `--ignore-whitespace` never rewrites what the user sees.

use serde::Serialize;
use similar::{capture_diff_slices, Algorithm, DiffOp};

use crate::large::strip_line_ending;

#[derive(Debug, Clone, Copy, Default)]
pub struct TextDiffOptions {
    /// Collapse runs of whitespace and trim each line before comparing.
    pub ignore_whitespace: bool,
    /// Compare lines case-insensitively (Unicode lowercase).
    pub ignore_case: bool,
    /// Context lines around each hunk in unified output.
    pub context_lines: usize,
}

impl TextDiffOptions {
    pub fn new() -> Self {
        TextDiffOptions {
            ignore_whitespace: false,
            ignore_case: false,
            context_lines: 3,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct TextDiffStats {
    pub left_lines: usize,
    pub right_lines: usize,
    pub added_lines: usize,
    pub removed_lines: usize,
    pub unchanged_lines: usize,
}

impl TextDiffStats {
    pub fn is_identical(&self) -> bool {
        self.added_lines == 0 && self.removed_lines == 0
    }
}

fn split_lines(text: &str) -> Vec<&str> {
    // Keep a trailing empty segment out: "a\n" is one line, not two.
    let mut lines: Vec<&str> = text.split('\n').collect();
    if lines.last() == Some(&"") {
        lines.pop();
    }
    lines.into_iter().map(strip_line_ending).collect()
}

fn normalize(line: &str, opts: &TextDiffOptions) -> String {
    let mut s = if opts.ignore_whitespace {
        line.split_whitespace().collect::<Vec<_>>().join(" ")
    } else {
        line.to_string()
    };
    if opts.ignore_case {
        s = s.to_lowercase();
    }
    s
}

struct Prepared<'a> {
    left: Vec<&'a str>,
    right: Vec<&'a str>,
    ops: Vec<DiffOp>,
    stats: TextDiffStats,
}

fn prepare<'a>(left: &'a str, right: &'a str, opts: &TextDiffOptions) -> Prepared<'a> {
    let left_lines = split_lines(left);
    let right_lines = split_lines(right);
    let left_keys: Vec<String> = left_lines.iter().map(|l| normalize(l, opts)).collect();
    let right_keys: Vec<String> = right_lines.iter().map(|l| normalize(l, opts)).collect();
    let ops = capture_diff_slices(Algorithm::Myers, &left_keys, &right_keys);
    let mut stats = TextDiffStats {
        left_lines: left_lines.len(),
        right_lines: right_lines.len(),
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
    Prepared {
        left: left_lines,
        right: right_lines,
        ops,
        stats,
    }
}

/// Statistics only; cheaper than building the unified text.
pub fn text_diff_stats(left: &str, right: &str, opts: &TextDiffOptions) -> TextDiffStats {
    prepare(left, right, opts).stats
}

/// Unified diff with `--- left_label` / `+++ right_label` headers.
/// Returns an empty string when the inputs are identical under `opts`.
pub fn unified_diff(
    left: &str,
    right: &str,
    left_label: &str,
    right_label: &str,
    opts: &TextDiffOptions,
) -> String {
    let prepared = prepare(left, right, opts);
    if prepared.stats.is_identical() {
        return String::new();
    }
    let ctx = opts.context_lines;

    // Flatten ops into (tag, left_index, right_index) rows, tag in {' ','-','+'}.
    #[derive(Clone, Copy)]
    struct Row {
        tag: char,
        left_idx: Option<usize>,
        right_idx: Option<usize>,
    }
    let mut rows: Vec<Row> = Vec::new();
    for op in &prepared.ops {
        match *op {
            DiffOp::Equal {
                old_index,
                new_index,
                len,
            } => {
                for i in 0..len {
                    rows.push(Row {
                        tag: ' ',
                        left_idx: Some(old_index + i),
                        right_idx: Some(new_index + i),
                    });
                }
            }
            DiffOp::Delete {
                old_index, old_len, ..
            } => {
                for i in 0..old_len {
                    rows.push(Row {
                        tag: '-',
                        left_idx: Some(old_index + i),
                        right_idx: None,
                    });
                }
            }
            DiffOp::Insert {
                new_index, new_len, ..
            } => {
                for i in 0..new_len {
                    rows.push(Row {
                        tag: '+',
                        left_idx: None,
                        right_idx: Some(new_index + i),
                    });
                }
            }
            DiffOp::Replace {
                old_index,
                old_len,
                new_index,
                new_len,
            } => {
                for i in 0..old_len {
                    rows.push(Row {
                        tag: '-',
                        left_idx: Some(old_index + i),
                        right_idx: None,
                    });
                }
                for i in 0..new_len {
                    rows.push(Row {
                        tag: '+',
                        left_idx: None,
                        right_idx: Some(new_index + i),
                    });
                }
            }
        }
    }

    // Group rows into hunks: changed rows plus `ctx` unchanged rows around
    // them; hunks merge when their context windows touch.
    let changed: Vec<usize> = rows
        .iter()
        .enumerate()
        .filter(|(_, r)| r.tag != ' ')
        .map(|(i, _)| i)
        .collect();
    let mut hunks: Vec<(usize, usize)> = Vec::new(); // [start, end) into rows
    for &i in &changed {
        let start = i.saturating_sub(ctx);
        let end = (i + ctx + 1).min(rows.len());
        match hunks.last_mut() {
            Some((_, last_end)) if start <= *last_end => {
                *last_end = (*last_end).max(end);
            }
            _ => hunks.push((start, end)),
        }
    }

    let mut out = String::new();
    out.push_str(&format!("--- {left_label}\n+++ {right_label}\n"));
    for (start, end) in hunks {
        let hunk = &rows[start..end];
        let left_start = hunk.iter().filter_map(|r| r.left_idx).next();
        let right_start = hunk.iter().filter_map(|r| r.right_idx).next();
        let left_count = hunk.iter().filter(|r| r.left_idx.is_some()).count();
        let right_count = hunk.iter().filter(|r| r.right_idx.is_some()).count();
        // Unified format: a zero-length range starts at the line before.
        let left_disp = match left_start {
            Some(i) => i + 1,
            None => 0,
        };
        let right_disp = match right_start {
            Some(i) => i + 1,
            None => 0,
        };
        out.push_str(&format!(
            "@@ -{left_disp},{left_count} +{right_disp},{right_count} @@\n"
        ));
        for row in hunk {
            let text = match row.tag {
                '+' => prepared.right[row.right_idx.unwrap()],
                _ => prepared.left[row.left_idx.unwrap()],
            };
            out.push(row.tag);
            out.push_str(text);
            out.push('\n');
        }
    }
    out
}
