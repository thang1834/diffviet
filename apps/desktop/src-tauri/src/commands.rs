//! Desktop command logic, deliberately free of Tauri types so it can be
//! unit-tested headlessly (`cargo test --no-default-features`) on machines
//! without webview system libraries. `lib.rs` wraps these as
//! `#[tauri::command]`s when the `gui` feature is on.
//!
//! Path policy: the frontend may only ask about paths the user picked
//! (native file/folder/save dialogs in `lib.rs`, feature 65). Read paths
//! are canonicalized and must exist; `read_text_file` refuses folders and
//! files over the size cap. The single write path is `save_text_file`:
//! it refuses to overwrite unless the UI explicitly confirmed, and even
//! then the previous content is renamed to a `.bak` backup first — the
//! same never-destroy rule sync follows in diffviet-core, which also
//! re-validates destinations inside the roots and never deletes. There
//! is intentionally no delete command.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use diffviet_core::large::{
    diff_large_files, diff_large_files_with_progress, LargeDiffStats, LargeProgress,
    DEFAULT_DEADLINE,
};
use diffviet_core::{
    compare_trees, execute_sync, merge3_files, plan_sync, read_lines_range, scan_tree, LineChunk,
    Merge3Result, SyncPlan, SyncReport, TreeDiff,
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
pub struct FileInfo {
    pub path: String,
    pub size: u64,
    pub is_dir: bool,
}

/// Metadata for a user-picked path, so the UI can label what was chosen
/// (and warn before treating a huge file as editable text).
pub fn file_info(path: &str) -> Result<FileInfo, String> {
    let canonical = canonical_existing(path)?;
    let meta = fs::metadata(&canonical).map_err(|e| e.to_string())?;
    Ok(FileInfo {
        path: canonical.to_string_lossy().into_owned(),
        size: meta.len(),
        is_dir: meta.is_dir(),
    })
}

#[derive(Debug, Serialize)]
pub struct SavedFile {
    pub path: String,
    pub bytes: usize,
    /// Backup of the previous content (`<name>.bak`, `.bak.1`, ...) when
    /// an existing file was overwritten; `None` for a new file.
    pub backup: Option<String>,
}

/// First free `<file>.bak`, `<file>.bak.1`, ... name next to `dst`.
/// Mirrors the backup naming in diffviet-core sync (kept private there).
fn next_backup_path(dst: &Path) -> PathBuf {
    let file_name = dst
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let parent = dst.parent().unwrap_or_else(|| Path::new("."));
    let first = parent.join(format!("{file_name}.bak"));
    if !first.exists() {
        return first;
    }
    for i in 1.. {
        let candidate = parent.join(format!("{file_name}.bak.{i}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    unreachable!()
}

/// Save text to a path the user picked in the native save dialog
/// (feature 65; also how a merge3 result is written back, feature 67).
///
/// Safety: content is capped at [`MAX_TEXT_FILE_BYTES`]; an existing
/// file is only overwritten when `confirm_overwrite` is true, and its
/// previous content is first renamed to a `.bak` backup (restored if
/// the write fails). The parent folder must already exist — the save
/// dialog guarantees that, and creating folders implicitly would widen
/// the write surface.
pub fn save_text_file(
    path: &str,
    content: &str,
    confirm_overwrite: bool,
) -> Result<SavedFile, String> {
    if content.len() as u64 > MAX_TEXT_FILE_BYTES {
        return Err(format!(
            "content is {} bytes, over the {}-byte text limit",
            content.len(),
            MAX_TEXT_FILE_BYTES
        ));
    }
    let target = Path::new(path);
    let file_name = target
        .file_name()
        .ok_or_else(|| format!("{} has no file name", target.display()))?;
    let parent = target
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| format!("{} has no parent folder", target.display()))?;
    let canonical_parent =
        fs::canonicalize(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
    if !canonical_parent.is_dir() {
        return Err(format!("{} is not a folder", canonical_parent.display()));
    }
    let dst = canonical_parent.join(file_name);

    let mut backup_path: Option<PathBuf> = None;
    if dst.exists() {
        if dst.is_dir() {
            return Err(format!("{} is a folder", dst.display()));
        }
        if !confirm_overwrite {
            return Err(format!(
                "{} already exists; confirm overwrite to replace it (a .bak backup is kept)",
                dst.display()
            ));
        }
        let backup = next_backup_path(&dst);
        fs::rename(&dst, &backup).map_err(|e| format!("{}: {e}", dst.display()))?;
        backup_path = Some(backup);
    }

    match fs::write(&dst, content) {
        Ok(()) => Ok(SavedFile {
            path: dst.to_string_lossy().into_owned(),
            bytes: content.len(),
            backup: backup_path.map(|b| b.to_string_lossy().into_owned()),
        }),
        Err(e) => {
            // Best effort: put the original back.
            if let Some(backup) = backup_path {
                let _ = fs::rename(&backup, &dst);
            }
            Err(format!("{}: {e}", dst.display()))
        }
    }
}

/// One chunk of lines from a (possibly huge) file for preview paging
/// (feature 67). `max_lines` is clamped inside diffviet-core.
pub fn read_lines_chunk(
    path: &str,
    start_line: usize,
    max_lines: usize,
) -> Result<LineChunk, String> {
    let canonical = canonical_existing(path)?;
    if !canonical.is_file() {
        return Err(format!("{} is not a file", canonical.display()));
    }
    read_lines_range(&canonical, start_line, max_lines).map_err(|e| e.to_string())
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

/// Validate the two sync roots: both must be folders, and they must not
/// be the same folder or nested inside each other — syncing a tree into
/// itself (or into its own subtree) would copy files onto themselves.
fn canonical_sync_roots(left: &str, right: &str) -> Result<(PathBuf, PathBuf), String> {
    let left_root = canonical_dir(left)?;
    let right_root = canonical_dir(right)?;
    if left_root == right_root {
        return Err("left and right are the same folder".to_string());
    }
    if left_root.starts_with(&right_root) || right_root.starts_with(&left_root) {
        return Err("left and right folders are nested inside each other".to_string());
    }
    Ok((left_root, right_root))
}

/// Two-way sync plan (dry-run by construction: planning writes nothing).
/// No persisted baseline yet, so differing files surface as conflicts.
pub fn sync_plan(left: &str, right: &str) -> Result<SyncPlan, String> {
    let (left_root, right_root) = canonical_sync_roots(left, right)?;
    let left_scan = scan_tree(&left_root).map_err(|e| e.to_string())?;
    let right_scan = scan_tree(&right_root).map_err(|e| e.to_string())?;
    Ok(plan_sync(&left_scan, &right_scan, None))
}

/// Execute a fresh sync plan. `confirm` must be explicitly true; anything
/// else is a dry-run that writes nothing.
pub fn sync_apply(left: &str, right: &str, confirm: bool) -> Result<SyncReport, String> {
    let (left_root, right_root) = canonical_sync_roots(left, right)?;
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

/// Registry of in-flight large-file jobs so the UI cancel button can
/// reach the worker (feature 67). The GUI shell keeps one instance in
/// Tauri state; the logic is headless-testable here.
#[derive(Default)]
pub struct LargeJobs {
    flags: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl LargeJobs {
    pub fn new() -> Self {
        Self::default()
    }

    /// Register `job_id` and return its cancel flag. Re-registering the
    /// same id replaces the old flag (the UI uses one id per run).
    pub fn register(&self, job_id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        self.flags
            .lock()
            .expect("large jobs mutex poisoned")
            .insert(job_id.to_string(), Arc::clone(&flag));
        flag
    }

    /// Ask a running job to stop at its next chunk boundary.
    /// Returns false when no such job is registered.
    pub fn cancel(&self, job_id: &str) -> bool {
        match self
            .flags
            .lock()
            .expect("large jobs mutex poisoned")
            .get(job_id)
        {
            Some(flag) => {
                flag.store(true, Ordering::Relaxed);
                true
            }
            None => false,
        }
    }

    /// Drop a finished job so ids do not accumulate.
    pub fn finish(&self, job_id: &str) {
        self.flags
            .lock()
            .expect("large jobs mutex poisoned")
            .remove(job_id);
    }
}

/// Large-file diff with progress + cancellation (feature 67 UI path).
/// `on_progress` is wired to a Tauri event by the GUI shell.
pub fn large_file_diff_with_progress(
    left: &str,
    right: &str,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(LargeProgress),
) -> Result<LargeDiffStats, String> {
    let left_path = canonical_existing(left)?;
    let right_path = canonical_existing(right)?;
    diff_large_files_with_progress(
        &left_path,
        &right_path,
        DEFAULT_DEADLINE,
        cancel,
        on_progress,
    )
    .map_err(|e| e.to_string())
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

    #[test]
    fn save_text_file_requires_confirm_and_keeps_backup() {
        let dir = TempDir::new("save");
        let target = dir.0.join("out.txt").to_string_lossy().into_owned();

        // New file: no confirm needed, no backup.
        let saved = save_text_file(&target, "v1\n", false).unwrap();
        assert_eq!(saved.bytes, 3);
        assert!(saved.backup.is_none());

        // Existing file without confirm: refused, content untouched.
        assert!(save_text_file(&target, "v2\n", false).is_err());
        assert_eq!(fs::read_to_string(&target).unwrap(), "v1\n");

        // Confirmed overwrite keeps the previous content as .bak.
        let saved = save_text_file(&target, "v2\n", true).unwrap();
        let backup = saved.backup.expect("backup path");
        assert!(backup.ends_with("out.txt.bak"));
        assert_eq!(fs::read_to_string(&backup).unwrap(), "v1\n");
        assert_eq!(fs::read_to_string(&target).unwrap(), "v2\n");

        // Second overwrite takes .bak.1, never clobbering the first backup.
        let saved = save_text_file(&target, "v3\n", true).unwrap();
        assert!(saved.backup.unwrap().ends_with("out.txt.bak.1"));

        // Missing parent folder / folder target are refused.
        let missing = dir.0.join("nope/out.txt").to_string_lossy().into_owned();
        assert!(save_text_file(&missing, "x", true).is_err());
        assert!(save_text_file(&dir.dir(), "x", true).is_err());
    }

    #[test]
    fn file_info_and_read_lines_chunk() {
        let dir = TempDir::new("info-chunk");
        let file = dir.write("a.txt", "one\ntwo\nthree\n");
        let info = file_info(&file).unwrap();
        assert_eq!(info.size, 14);
        assert!(!info.is_dir);
        assert!(file_info(&dir.dir()).unwrap().is_dir);
        assert!(file_info("/definitely/not/here.txt").is_err());

        let chunk = read_lines_chunk(&file, 1, 1).unwrap();
        assert_eq!(chunk.start_line, 1);
        assert_eq!(chunk.lines, vec!["two"]);
        assert!(chunk.has_more);
        assert!(read_lines_chunk(&dir.dir(), 0, 10).is_err());
    }

    #[test]
    fn sync_rejects_same_or_nested_roots() {
        let left = TempDir::new("sync-guard-left");
        let right = TempDir::new("sync-guard-right");
        assert!(sync_plan(&left.dir(), &left.dir()).is_err());
        assert!(sync_apply(&left.dir(), &left.dir(), true).is_err());
        let nested = left.0.join("inner");
        fs::create_dir_all(&nested).unwrap();
        let nested = nested.to_string_lossy().into_owned();
        assert!(sync_plan(&left.dir(), &nested).is_err());
        assert!(sync_plan(&nested, &left.dir()).is_err());
        // Distinct roots still plan fine.
        assert!(sync_plan(&left.dir(), &right.dir()).is_ok());
    }

    #[test]
    fn large_jobs_cancel_reaches_worker() {
        let dir = TempDir::new("large-jobs");
        let mut content = String::new();
        for i in 0..20_000 {
            content.push_str(&format!("line {i}\n"));
        }
        let left = dir.write("left.log", &content);
        let right = dir.write("right.log", &content);

        let jobs = LargeJobs::new();
        assert!(!jobs.cancel("missing"));
        let flag = jobs.register("job-1");
        // Cancel from the first progress callback, like the UI button.
        let jobs_ref = &jobs;
        let mut cancelled = false;
        let result = large_file_diff_with_progress(&left, &right, &flag, &mut |_| {
            if !cancelled {
                cancelled = true;
                assert!(jobs_ref.cancel("job-1"));
            }
        });
        assert!(result.unwrap_err().contains("cancelled"));
        jobs.finish("job-1");
        assert!(!jobs.cancel("job-1"));

        // Uncancelled run reports progress and finishes clean.
        let flag = jobs.register("job-2");
        let mut events = 0;
        let stats =
            large_file_diff_with_progress(&left, &right, &flag, &mut |_| events += 1).unwrap();
        assert!(stats.is_identical());
        assert!(events >= 2);
        jobs.finish("job-2");
    }
}
