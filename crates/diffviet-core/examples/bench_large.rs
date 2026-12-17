//! Manual benchmark for large-file diff + merge3 (feature 67).
//!
//! Run: `cargo run --release --example bench_large -- [lines]`
//! Default 200_000 lines, 5% of lines edited on each side.
//! Generates synthetic files in a temp dir, measures streaming hash,
//! deadline-bounded diff, and 3-way merge, then cleans up.

use std::fs;
use std::time::{Duration, Instant};

use diffviet_core::large::{diff_line_hashes, hash_lines_streaming};
use diffviet_core::merge3_files;

fn main() {
    let lines: usize = std::env::args()
        .nth(1)
        .and_then(|a| a.parse().ok())
        .unwrap_or(200_000);
    let dir = std::env::temp_dir().join(format!("diffviet-bench-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();

    let mut base = String::new();
    let mut left = String::new();
    let mut right = String::new();
    for i in 0..lines {
        base.push_str(&format!("line {i} lorem ipsum dolor sit amet\n"));
        // Left edits every 20th line (5%), right edits a disjoint 5%.
        if i % 20 == 0 {
            left.push_str(&format!("line {i} LEFT edit consectetur\n"));
        } else {
            left.push_str(&format!("line {i} lorem ipsum dolor sit amet\n"));
        }
        if i % 20 == 10 {
            right.push_str(&format!("line {i} RIGHT edit adipiscing\n"));
        } else {
            right.push_str(&format!("line {i} lorem ipsum dolor sit amet\n"));
        }
    }
    let base_path = dir.join("base.log");
    let left_path = dir.join("left.log");
    let right_path = dir.join("right.log");
    fs::write(&base_path, &base).unwrap();
    fs::write(&left_path, &left).unwrap();
    fs::write(&right_path, &right).unwrap();
    println!("lines={lines} file_bytes={} edited_per_side=5%", base.len());

    let t = Instant::now();
    let left_hashes = hash_lines_streaming(&left_path).unwrap();
    let right_hashes = hash_lines_streaming(&right_path).unwrap();
    println!("stream-hash 2 files: {:?}", t.elapsed());

    let t = Instant::now();
    let stats = diff_line_hashes(&left_hashes, &right_hashes, Duration::from_secs(30));
    println!(
        "diff: {:?} added={} removed={} unchanged={} similarity={:.4} deadline_exceeded={}",
        t.elapsed(),
        stats.added_lines,
        stats.removed_lines,
        stats.unchanged_lines,
        stats.similarity,
        stats.deadline_exceeded
    );

    let t = Instant::now();
    let merged = merge3_files(&base_path, &left_path, &right_path).unwrap();
    println!(
        "merge3: {:?} clean={} conflicts={} merged_bytes={}",
        t.elapsed(),
        merged.clean,
        merged.conflicts,
        merged.text.len()
    );

    let _ = fs::remove_dir_all(&dir);
}
