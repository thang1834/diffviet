//! diffviet-core — shared Rust core for DiffViet phase 5 surfaces
//! (desktop Tauri app and the `diffviet` CLI; see ADR-0008).
//!
//! Privacy-first by construction: everything here operates on local files
//! only, makes no network calls, never deletes user files, and treats
//! sync execution as opt-in (`confirm`) with backups before overwrites.
//!
//! Modules:
//! - [`tree`]: recursive folder scan + comparison (feature 66)
//! - [`sync`]: two-way sync plan/execute with conflicts (feature 66)
//! - [`large`]: streaming large-file line-hash diff with deadline (67)
//! - [`merge3`]: three-way merge with conflict markers (feature 67)
//! - [`text`]: unified text diff with ignore-whitespace/case options
//! - [`hash`]: FNV-1a content hashing (change detection only, not crypto)

pub mod error;
pub mod hash;
pub mod large;
pub mod merge3;
pub mod sync;
pub mod text;
pub mod tree;

pub use error::{CoreError, Result};
pub use large::{
    diff_large_files, diff_large_files_with_progress, read_lines_range, LargeDiffStats, LargePhase,
    LargeProgress, LineChunk,
};
pub use merge3::{merge3_files, merge3_text, Merge3Result};
pub use sync::{execute_sync, plan_sync, SyncAction, SyncPlan, SyncReport};
pub use text::{text_diff_stats, unified_diff, TextDiffOptions, TextDiffStats};
pub use tree::{compare_trees, scan_tree, validate_within, FileEntry, TreeDiff, TreeScan};
