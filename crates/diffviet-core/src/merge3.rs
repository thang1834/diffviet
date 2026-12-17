//! Three-way line merge (feature 67), built on `similar` 3's native
//! `TextMerge`: non-overlapping edits from both sides combine, overlapping
//! different edits become conflict blocks with `<<<<<<<` / `=======` /
//! `>>>>>>>` markers.

use std::path::Path;

use serde::Serialize;
use similar::TextMerge;

use crate::error::Result;
use crate::large::read_lines_streaming;

#[derive(Debug, Clone, Serialize)]
pub struct Merge3Result {
    /// Merged text, with conflict markers when `conflicts > 0`.
    pub text: String,
    pub conflicts: usize,
    pub clean: bool,
}

/// Merge `left` and `right`, both derived from `base`.
/// Labels appear in conflict markers (e.g. file names).
pub fn merge3_text(
    base: &str,
    left: &str,
    right: &str,
    left_label: &str,
    right_label: &str,
) -> Merge3Result {
    let mut merge = TextMerge::from_lines(base, left, right);
    merge.labels("base", left_label, right_label);
    let conflicts = merge.conflict_count();
    Merge3Result {
        text: merge.to_string(),
        conflicts,
        clean: conflicts == 0,
    }
}

/// Merge three files, streaming each into lines first so very large inputs
/// do not need a second in-memory copy of the raw bytes.
pub fn merge3_files(base: &Path, left: &Path, right: &Path) -> Result<Merge3Result> {
    let join = |lines: Vec<String>| -> String {
        if lines.is_empty() {
            String::new()
        } else {
            let mut s = lines.join("\n");
            s.push('\n');
            s
        }
    };
    let base_text = join(read_lines_streaming(base)?);
    let left_text = join(read_lines_streaming(left)?);
    let right_text = join(read_lines_streaming(right)?);
    Ok(merge3_text(
        &base_text,
        &left_text,
        &right_text,
        &left.display().to_string(),
        &right.display().to_string(),
    ))
}
