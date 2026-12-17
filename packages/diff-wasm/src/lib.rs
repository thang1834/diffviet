//! DiffViet WASM diff core (feature #68, ADR-0003).
//!
//! Wraps the Rust `similar` crate (Myers / Patience / Histogram, with a
//! deadline after which the algorithm approximates instead of running
//! unbounded) behind a tiny JSON boundary so the web worker can swap it in
//! for jsdiff and fall back when the artifact fails to load.
//!
//! The pure logic (`diff_lines_json`) is separate from the wasm-bindgen
//! exports so `cargo test` exercises it natively.
//!
//! Line semantics: `similar` tokenizes lines keeping their newline, so a
//! final line without `\n` differs from the same line with one. Callers
//! that diff line arrays should join with a trailing `\n` (the web worker
//! and the benchmark both do).

use std::fmt::Write as _;
use std::time::Duration;

use similar::{Algorithm, DiffTag, TextDiff};

/// One diff operation over line ranges (0-based starts, lengths in lines).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Op {
    pub tag: &'static str, // "equal" | "delete" | "insert" | "replace"
    pub old_start: usize,
    pub old_len: usize,
    pub new_start: usize,
    pub new_len: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Hunk {
    pub old_start: usize,
    pub old_count: usize,
    pub new_start: usize,
    pub new_count: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffOutput {
    pub algorithm: &'static str,
    pub ops: Vec<Op>,
    pub hunks: Vec<Hunk>,
    pub added: usize,
    pub removed: usize,
    pub unchanged: usize,
}

pub fn parse_algorithm(name: &str) -> Result<(Algorithm, &'static str), String> {
    match name {
        "myers" => Ok((Algorithm::Myers, "myers")),
        "patience" => Ok((Algorithm::Patience, "patience")),
        "histogram" => Ok((Algorithm::Histogram, "histogram")),
        other => Err(format!(
            "unknown algorithm {other:?} (expected myers|patience|histogram)"
        )),
    }
}

/// Core diff. `deadline_ms == 0` means no deadline; otherwise `similar`
/// approximates once the budget is exceeded (Myers/Patience/Histogram all
/// honour it) instead of running unbounded on pathological input.
pub fn diff_lines_core(
    left: &str,
    right: &str,
    algorithm: &str,
    deadline_ms: u32,
) -> Result<DiffOutput, String> {
    let (alg, alg_name) = parse_algorithm(algorithm)?;
    let mut config = TextDiff::configure();
    config.algorithm(alg);
    if deadline_ms > 0 {
        config.timeout(Duration::from_millis(u64::from(deadline_ms)));
    }
    let diff = config.diff_lines(left, right);

    let mut ops = Vec::with_capacity(diff.ops().len());
    let (mut added, mut removed, mut unchanged) = (0usize, 0usize, 0usize);
    for op in diff.ops() {
        let (tag, old_range, new_range) = op.as_tag_tuple();
        let tag = match tag {
            DiffTag::Equal => "equal",
            DiffTag::Delete => "delete",
            DiffTag::Insert => "insert",
            DiffTag::Replace => "replace",
        };
        let entry = Op {
            tag,
            old_start: old_range.start,
            old_len: old_range.end - old_range.start,
            new_start: new_range.start,
            new_len: new_range.end - new_range.start,
        };
        if tag == "equal" {
            unchanged += entry.old_len;
        } else {
            removed += entry.old_len;
            added += entry.new_len;
        }
        ops.push(entry);
    }

    // Hunks group consecutive non-equal ops (no context lines; the UI
    // folds context itself, same as the jsdiff path in diff-core).
    let mut hunks: Vec<Hunk> = Vec::new();
    for op in &ops {
        if op.tag == "equal" {
            continue;
        }
        match hunks.last_mut() {
            Some(hunk)
                if hunk.old_start + hunk.old_count == op.old_start
                    && hunk.new_start + hunk.new_count == op.new_start =>
            {
                hunk.old_count += op.old_len;
                hunk.new_count += op.new_len;
            }
            _ => hunks.push(Hunk {
                old_start: op.old_start,
                old_count: op.old_len,
                new_start: op.new_start,
                new_count: op.new_len,
            }),
        }
    }

    Ok(DiffOutput {
        algorithm: alg_name,
        ops,
        hunks,
        added,
        removed,
        unchanged,
    })
}

/// Serialize without serde: the shape is fixed and numeric-only, so a
/// hand-rolled writer keeps the .wasm small.
pub fn diff_lines_json(
    left: &str,
    right: &str,
    algorithm: &str,
    deadline_ms: u32,
) -> Result<String, String> {
    let out = diff_lines_core(left, right, algorithm, deadline_ms)?;
    let mut json = String::with_capacity(128 + out.ops.len() * 72);
    let _ = write!(json, "{{\"algorithm\":\"{}\",\"ops\":[", out.algorithm);
    for (i, op) in out.ops.iter().enumerate() {
        if i > 0 {
            json.push(',');
        }
        let _ = write!(
            json,
            "{{\"tag\":\"{}\",\"oldStart\":{},\"oldLen\":{},\"newStart\":{},\"newLen\":{}}}",
            op.tag, op.old_start, op.old_len, op.new_start, op.new_len
        );
    }
    json.push_str("],\"hunks\":[");
    for (i, hunk) in out.hunks.iter().enumerate() {
        if i > 0 {
            json.push(',');
        }
        let _ = write!(
            json,
            "{{\"oldStart\":{},\"oldCount\":{},\"newStart\":{},\"newCount\":{}}}",
            hunk.old_start, hunk.old_count, hunk.new_start, hunk.new_count
        );
    }
    let _ = write!(
        json,
        "],\"stats\":{{\"added\":{},\"removed\":{},\"unchanged\":{},\"hunks\":{}}}}}",
        out.added,
        out.removed,
        out.unchanged,
        out.hunks.len()
    );
    Ok(json)
}

// --- wasm-bindgen boundary -------------------------------------------------
// Compiled for every target (wasm-bindgen is a no-op shim natively) so the
// native test build covers these signatures too.

use wasm_bindgen::prelude::*;

/// Diff two texts line by line. Returns a JSON string:
/// `{algorithm, ops:[{tag,oldStart,oldLen,newStart,newLen}],
///   hunks:[{oldStart,oldCount,newStart,newCount}],
///   stats:{added,removed,unchanged,hunks}}`
/// `algorithm` is "myers" | "patience" | "histogram"; `deadline_ms` 0 = none.
#[wasm_bindgen]
pub fn diff_lines(
    left: &str,
    right: &str,
    algorithm: &str,
    deadline_ms: u32,
) -> Result<String, JsValue> {
    diff_lines_json(left, right, algorithm, deadline_ms).map_err(JsValue::from)
}

#[wasm_bindgen]
pub fn version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tags(out: &DiffOutput) -> Vec<&'static str> {
        out.ops.iter().map(|op| op.tag).collect()
    }

    #[test]
    fn identical_input_is_one_equal_op() {
        let out = diff_lines_core("a\nb\nc\n", "a\nb\nc\n", "myers", 0).unwrap();
        assert_eq!(tags(&out), ["equal"]);
        assert_eq!(out.unchanged, 3);
        assert!(out.hunks.is_empty());
    }

    #[test]
    fn empty_inputs() {
        let out = diff_lines_core("", "", "histogram", 0).unwrap();
        assert_eq!(out.added + out.removed + out.unchanged, 0);
        let out = diff_lines_core("", "x\ny\n", "myers", 0).unwrap();
        assert_eq!(out.added, 2);
        assert_eq!(out.hunks.len(), 1);
        let out = diff_lines_core("x\ny\n", "", "patience", 0).unwrap();
        assert_eq!(out.removed, 2);
    }

    #[test]
    fn replace_insert_delete_stats_and_hunks() {
        let left = "one\ntwo\nthree\nfour\nfive\n";
        let right = "one\nTWO\nthree\nfour\nfive\nsix\n";
        for alg in ["myers", "patience", "histogram"] {
            let out = diff_lines_core(left, right, alg, 0).unwrap();
            assert_eq!(out.algorithm, alg);
            assert_eq!(out.removed, 1, "{alg}");
            assert_eq!(out.added, 2, "{alg}"); // TWO + six
            assert_eq!(out.unchanged, 4, "{alg}");
            assert_eq!(out.hunks.len(), 2, "{alg}");
            assert_eq!(out.hunks[0].old_start, 1);
            // Ops tile both sides exactly.
            assert_eq!(out.ops.iter().map(|op| op.old_len).sum::<usize>(), 5);
            assert_eq!(out.ops.iter().map(|op| op.new_len).sum::<usize>(), 6);
        }
    }

    #[test]
    fn moved_block_stays_small_with_histogram_and_patience() {
        let left = "fn a() {}\nfn b() {}\nfn c() {}\nfn d() {}\n";
        let right = "fn b() {}\nfn c() {}\nfn d() {}\nfn a() {}\n";
        for alg in ["myers", "patience", "histogram"] {
            let out = diff_lines_core(left, right, alg, 0).unwrap();
            assert_eq!(out.added, 1, "{alg}");
            assert_eq!(out.removed, 1, "{alg}");
            assert_eq!(out.unchanged, 3, "{alg}");
        }
    }

    #[test]
    fn unknown_algorithm_is_an_error_not_a_panic() {
        assert!(diff_lines_core("a\n", "b\n", "lcs", 0).is_err());
        assert!(diff_lines_json("a\n", "b\n", "", 0).is_err());
    }

    #[test]
    fn deadline_bounds_pathological_repetition() {
        // Every line identical except scattered edits: the classic Myers
        // blow-up shape. With a 50 ms deadline it must still return a
        // tiling result instead of running unbounded.
        let mut left = String::new();
        let mut right = String::new();
        for i in 0..4000 {
            left.push_str("}\n");
            right.push_str(if i % 97 == 0 { "} // x\n" } else { "}\n" });
        }
        let started = std::time::Instant::now();
        let out = diff_lines_core(&left, &right, "myers", 50).unwrap();
        assert!(started.elapsed() < Duration::from_secs(10));
        assert_eq!(out.ops.iter().map(|op| op.old_len).sum::<usize>(), 4000);
        assert_eq!(out.ops.iter().map(|op| op.new_len).sum::<usize>(), 4000);
    }

    #[test]
    fn json_shape_is_stable() {
        let json = diff_lines_json("a\nb\n", "a\nB\nc\n", "histogram", 0).unwrap();
        assert!(json.starts_with("{\"algorithm\":\"histogram\",\"ops\":["));
        assert!(json.contains("\"tag\":\"equal\",\"oldStart\":0,\"oldLen\":1"));
        assert!(json.contains("\"stats\":{\"added\":2,\"removed\":1,\"unchanged\":1,\"hunks\":1}"));
        assert!(!json.contains(",]") && !json.contains(",}"));
    }

    #[test]
    fn vietnamese_text_round_trips_by_line() {
        let left = "Điều 1: Bên A cung cấp dịch vụ.\nĐiều 2: Thời hạn 12 tháng.\n";
        let right = "Điều 1: Bên A cung cấp dịch vụ.\nĐiều 2: Thời hạn 24 tháng.\n";
        let out = diff_lines_core(left, right, "myers", 0).unwrap();
        assert_eq!((out.added, out.removed, out.unchanged), (1, 1, 1));
    }
}
