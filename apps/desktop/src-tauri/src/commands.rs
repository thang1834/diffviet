//! Desktop command logic, deliberately free of Tauri types so it can be
//! unit-tested headlessly (`cargo test --no-default-features`) on machines
//! without webview system libraries. `lib.rs` wraps these as
//! `#[tauri::command]`s when the `gui` feature is on.
//!
//! Path policy: the frontend may only ask about paths the user picked.
//! Every path is canonicalized and must exist; `read_text_file` refuses
//! folders and files over the size cap; sync writes go through
//! diffviet-core, which re-validates destinations inside the roots,
//! never deletes, and backs up before overwriting. There is intentionally
//! no generic "write file" or "delete file" command.

use std::fs;
use std::path::{Path, PathBuf};

use diffviet_core::large::{diff_large_files, LargeDiffStats, DEFAULT_DEADLINE};
use diffviet_core::{
    compare_trees, execute_sync, merge3_files, plan_sync, scan_tree, Merge3Result, SyncPlan,
    SyncReport, TreeDiff,
};
use serde::Serialize;

/// Cap for loading a whole file into the webview as text (64 MiB).
/// Larger files should use `large_file_diff` (streaming) instead.
pub const MAX_TEXT_FILE_BYTES: u64 = 64 * 1024 * 1024;

fn canonical_existing(path: &str) -> Result<PathBuf, String> {
    let path = Path::new(path);
    fs::canonicalize(path).map_err(|e| format!("{}: {e}", path.display()))
}

fn canonical_dir(path: &str) -> Result<PathBuf, String> {
    let canonical = canonical_existing(path)?;
    if !canonical.is_dir() {
        return Err(format!("{} is not a folder", canonical.display()));
    }
    Ok(canonical)
}

/// Read a UTF-8 text file for display in the editor/diff view.
pub fn read_text_file(path: &str) -> Result<String, String> {
    let canonical = canonical_existing(path)?;
    let meta = fs::metadata(&canonical).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err(format!("{} is not a file", canonical.display()));
    }
    if meta.len() > MAX_TEXT_FILE_BYTES {
        return Err(format!(
            "{} is {} bytes, over the {}-byte text limit; use large-file diff",
            canonical.display(),
            meta.len(),
            MAX_TEXT_FILE_BYTES
        ));
    }
    let bytes = fs::read(&canonical).map_err(|e| e.to_string())?;
    String::from_utf8(bytes).map_err(|_| format!("{} is not valid UTF-8 text", canonical.display()))
}

#[derive(Debug, Serialize)]
pub struct FolderDiffResult {
    pub diff: TreeDiff,
    pub warnings: Vec<String>,
}

/// Recursive folder diff (feature 66).
pub fn scan_folder_diff(left: &str, right: &str) -> Result<FolderDiffResult, String> {
    let left_root = canonical_dir(left)?;
    let right_root = canonical_dir(right)?;
    let left_scan = scan_tree(&left_root).map_err(|e| e.to_string())?;
    let right_scan = scan_tree(&right_root).map_err(|e| e.to_string())?;
    let mut warnings = left_scan.warnings.clone();
    warnings.extend(right_scan.warnings.iter().cloned());
    Ok(FolderDiffResult {
        diff: compare_trees(&left_scan, &right_scan),
        warnings,
    })
}

/// Two-way sync plan (dry-run by construction: planning writes nothing).
/// No persisted baseline yet, so differing files surface as conflicts.
pub fn sync_plan(left: &str, right: &str) -> Result<SyncPlan, String> {
    let left_root = canonical_dir(left)?;
    let right_root = canonical_dir(right)?;
    let left_scan = scan_tree(&left_root).map_err(|e| e.to_string())?;
    let right_scan = scan_tree(&right_root).map_err(|e| e.to_string())?;
    Ok(plan_sync(&left_scan, &right_scan, None))
}

/// Execute a fresh sync plan. `confirm` must be explicitly true; anything
/// else is a dry-run that writes nothing.
pub fn sync_apply(left: &str, right: &str, confirm: bool) -> Result<SyncReport, String> {
    let left_root = canonical_dir(left)?;
    let right_root = canonical_dir(right)?;
    let left_scan = scan_tree(&left_root).map_err(|e| e.to_string())?;
    let right_scan = scan_tree(&right_root).map_err(|e| e.to_string())?;
    let plan = plan_sync(&left_scan, &right_scan, None);
    execute_sync(&plan, &left_root, &right_root, confirm).map_err(|e| e.to_string())
}

/// Streaming line-hash diff for very large text files (feature 67).
pub fn large_file_diff(left: &str, right: &str) -> Result<LargeDiffStats, String> {
    let left_path = canonical_existing(left)?;
    let right_path = canonical_existing(right)?;
    diff_large_files(&left_path, &right_path, DEFAULT_DEADLINE).map_err(|e| e.to_string())
}

/// Three-way merge of files on disk (feature 67). Returns merged text;
/// writing it back is a separate, explicit user action in the UI.
pub fn merge3(base: &str, left: &str, right: &str) -> Result<Merge3Result, String> {
    let base_path = canonical_existing(base)?;
    let left_path = canonical_existing(left)?;
    let right_path = canonical_existing(right)?;
    merge3_files(&base_path, &left_path, &right_path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TempDir(PathBuf);
    impl TempDir {
        fn new(tag: &str) -> Self {
            let dir = std::env::temp_dir().join(format!(
                "diffviet-desktop-test-{tag}-{}-{:?}",
                std::process::id(),
                std::thread::current().id()
            ));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            TempDir(dir)
        }
        fn write(&self, rel: &str, content: &str) -> String {
            let path = self.0.join(rel);
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).unwrap();
            }
            fs::write(&path, content).unwrap();
            path.to_string_lossy().into_owned()
        }
        fn dir(&self) -> String {
            self.0.to_string_lossy().into_owned()
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn read_text_file_validates_paths() {
        let dir = TempDir::new("read");
        let file = dir.write("a.txt", "hello\n");
        assert_eq!(read_text_file(&file).unwrap(), "hello\n");
        assert!(
            read_text_file(&dir.dir()).is_err(),
            "folder must be refused"
        );
        assert!(read_text_file("/definitely/not/here.txt").is_err());
    }

    #[test]
    fn folder_diff_and_sync_commands() {
        let left = TempDir::new("cmd-left");
        let right = TempDir::new("cmd-right");
        left.write("new.txt", "data\n");
        right.write("same.txt", "s\n");
        left.write("same.txt", "s\n");

        let result = scan_folder_diff(&left.dir(), &right.dir()).unwrap();
        assert_eq!(result.diff.only_left.len(), 1);
        assert_eq!(result.diff.same.len(), 1);

        let plan = sync_plan(&left.dir(), &right.dir()).unwrap();
        assert_eq!(plan.copies().count(), 1);

        // confirm=false writes nothing.
        let report = sync_apply(&left.dir(), &right.dir(), false).unwrap();
        assert!(report.dry_run);
        assert!(!right.0.join("new.txt").exists());

        let report = sync_apply(&left.dir(), &right.dir(), true).unwrap();
        assert!(!report.dry_run);
        assert_eq!(
            fs::read_to_string(right.0.join("new.txt")).unwrap(),
            "data\n"
        );
    }

    #[test]
    fn large_diff_and_merge3_commands() {
        let dir = TempDir::new("large-merge");
        let base = dir.write("base.txt", "one\ntwo\nthree\n");
        let left = dir.write("left.txt", "ONE\ntwo\nthree\n");
        let right = dir.write("right.txt", "one\ntwo\nTHREE\n");

        let stats = large_file_diff(&base, &left).unwrap();
        assert_eq!(stats.added_lines, 1);
        assert_eq!(stats.removed_lines, 1);

        let merged = merge3(&base, &left, &right).unwrap();
        assert!(merged.clean);
        assert_eq!(merged.text, "ONE\ntwo\nTHREE\n");
    }
}
