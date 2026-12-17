use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use diffviet_core::large::{diff_large_files, hash_lines_streaming};
use diffviet_core::sync::SyncAction;
use diffviet_core::{
    compare_trees, execute_sync, merge3_text, plan_sync, scan_tree, text_diff_stats, unified_diff,
    validate_within, TextDiffOptions,
};

/// Unique temp dir per test, removed on drop. Hand-rolled to avoid a
/// dev-dependency.
struct TempDir(PathBuf);

impl TempDir {
    fn new(tag: &str) -> Self {
        let dir = std::env::temp_dir().join(format!(
            "diffviet-core-test-{tag}-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        TempDir(dir)
    }
    fn write(&self, rel: &str, content: &str) -> PathBuf {
        let path = self.0.join(rel);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(&path, content).unwrap();
        path
    }
    fn read(&self, rel: &str) -> String {
        fs::read_to_string(self.0.join(rel)).unwrap()
    }
    fn exists(&self, rel: &str) -> bool {
        self.0.join(rel).exists()
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn scan_and_compare_trees() {
    let left = TempDir::new("tree-left");
    let right = TempDir::new("tree-right");
    left.write("same.txt", "hello\n");
    right.write("same.txt", "hello\n");
    left.write("changed.txt", "version 1\n");
    right.write("changed.txt", "version 2\n");
    left.write("only-left.txt", "L\n");
    right.write("sub/only-right.txt", "R\n");
    left.write("sub/nested.txt", "nested\n");
    right.write("sub/nested.txt", "nested\n");

    let diff = compare_trees(&scan_tree(&left.0).unwrap(), &scan_tree(&right.0).unwrap());
    assert_eq!(diff.only_left, vec![PathBuf::from("only-left.txt")]);
    assert_eq!(
        diff.only_right,
        vec![PathBuf::from("sub").join("only-right.txt")]
    );
    assert_eq!(diff.changed, vec![PathBuf::from("changed.txt")]);
    assert_eq!(diff.same.len(), 2);
    assert!(!diff.is_identical());
}

#[cfg(unix)]
#[test]
fn symlink_escaping_root_is_skipped_with_warning() {
    let root = TempDir::new("symlink-root");
    let outside = TempDir::new("symlink-outside");
    outside.write("secret.txt", "secret\n");
    root.write("normal.txt", "ok\n");
    std::os::unix::fs::symlink(outside.0.join("secret.txt"), root.0.join("escape.txt")).unwrap();
    std::os::unix::fs::symlink(&outside.0, root.0.join("escape-dir")).unwrap();
    // Symlink staying inside the root is followed.
    std::os::unix::fs::symlink(root.0.join("normal.txt"), root.0.join("alias.txt")).unwrap();

    let scan = scan_tree(&root.0).unwrap();
    assert!(scan.entries.contains_key(Path::new("normal.txt")));
    assert!(scan.entries.contains_key(Path::new("alias.txt")));
    assert!(!scan.entries.contains_key(Path::new("escape.txt")));
    assert!(
        scan.warnings
            .iter()
            .filter(|w| w.contains("outside"))
            .count()
            >= 2,
        "warnings: {:?}",
        scan.warnings
    );
}

#[test]
fn validate_within_rejects_traversal() {
    let root = Path::new("/tmp/some-root");
    assert!(validate_within(root, Path::new("a/b.txt")).is_ok());
    assert!(validate_within(root, Path::new("../evil.txt")).is_err());
    assert!(validate_within(root, Path::new("a/../../evil.txt")).is_err());
    assert!(validate_within(root, Path::new("/etc/passwd")).is_err());
}

#[test]
fn sync_dry_run_writes_nothing_then_apply_copies() {
    let left = TempDir::new("sync-left");
    let right = TempDir::new("sync-right");
    left.write("new.txt", "from left\n");
    right.write("other.txt", "from right\n");

    let plan = plan_sync(
        &scan_tree(&left.0).unwrap(),
        &scan_tree(&right.0).unwrap(),
        None,
    );
    assert_eq!(plan.copies().count(), 2);
    assert_eq!(plan.conflicts().count(), 0);

    let dry = execute_sync(&plan, &left.0, &right.0, false).unwrap();
    assert!(dry.dry_run);
    assert_eq!(dry.copied.len(), 2);
    assert!(!right.exists("new.txt"), "dry-run must not write");
    assert!(!left.exists("other.txt"), "dry-run must not write");

    let applied = execute_sync(&plan, &left.0, &right.0, true).unwrap();
    assert!(!applied.dry_run);
    assert_eq!(right.read("new.txt"), "from left\n");
    assert_eq!(left.read("other.txt"), "from right\n");
    // Originals are still there: sync copies, never moves/deletes.
    assert!(left.exists("new.txt") && right.exists("other.txt"));
}

#[test]
fn sync_conflict_without_baseline_and_backup_on_overwrite() {
    let left = TempDir::new("conflict-left");
    let right = TempDir::new("conflict-right");
    left.write("doc.txt", "left version\n");
    right.write("doc.txt", "right version\n");

    // No baseline: differing file is a conflict, apply must not touch it.
    let plan = plan_sync(
        &scan_tree(&left.0).unwrap(),
        &scan_tree(&right.0).unwrap(),
        None,
    );
    assert_eq!(plan.conflicts().count(), 1);
    let report = execute_sync(&plan, &left.0, &right.0, true).unwrap();
    assert_eq!(report.skipped_conflicts.len(), 1);
    assert_eq!(right.read("doc.txt"), "right version\n");

    // With baseline = right's current content, left is the side that
    // changed, so left wins and right's old content is kept as .bak.
    let baseline = scan_tree(&right.0).unwrap().baseline();
    let plan = plan_sync(
        &scan_tree(&left.0).unwrap(),
        &scan_tree(&right.0).unwrap(),
        Some(&baseline),
    );
    assert!(matches!(
        plan.actions.as_slice(),
        [SyncAction::CopyLeftToRight { .. }]
    ));
    let report = execute_sync(&plan, &left.0, &right.0, true).unwrap();
    assert_eq!(right.read("doc.txt"), "left version\n");
    assert_eq!(right.read("doc.txt.bak"), "right version\n");
    assert_eq!(report.backups, vec![PathBuf::from("doc.txt.bak")]);
}

#[test]
fn sync_both_changed_since_baseline_is_conflict() {
    let left = TempDir::new("both-left");
    let right = TempDir::new("both-right");
    left.write("doc.txt", "base\n");
    right.write("doc.txt", "base\n");
    let baseline = scan_tree(&left.0).unwrap().baseline();
    left.write("doc.txt", "left edit\n");
    right.write("doc.txt", "right edit\n");

    let plan = plan_sync(
        &scan_tree(&left.0).unwrap(),
        &scan_tree(&right.0).unwrap(),
        Some(&baseline),
    );
    assert_eq!(plan.conflicts().count(), 1);
    assert_eq!(plan.copies().count(), 0);
}

#[test]
fn sync_deletion_is_conflict_not_propagated() {
    let left = TempDir::new("del-left");
    let right = TempDir::new("del-right");
    left.write("doc.txt", "base\n");
    right.write("doc.txt", "base\n");
    let baseline = scan_tree(&left.0).unwrap().baseline();
    fs::remove_file(right.0.join("doc.txt")).unwrap();

    let plan = plan_sync(
        &scan_tree(&left.0).unwrap(),
        &scan_tree(&right.0).unwrap(),
        Some(&baseline),
    );
    assert_eq!(plan.conflicts().count(), 1);
    execute_sync(&plan, &left.0, &right.0, true).unwrap();
    assert!(left.exists("doc.txt"), "file must not be deleted");
    assert!(
        !right.exists("doc.txt"),
        "deletion must not be undone silently"
    );
}

#[test]
fn merge3_clean_combines_both_sides() {
    let base = "one\ntwo\nthree\nfour\nfive\n";
    let left = "ONE\ntwo\nthree\nfour\nfive\n";
    let right = "one\ntwo\nthree\nfour\nFIVE\n";
    let result = merge3_text(base, left, right, "left", "right");
    assert!(result.clean, "text: {}", result.text);
    assert_eq!(result.text, "ONE\ntwo\nthree\nfour\nFIVE\n");
}

#[test]
fn merge3_conflict_has_markers() {
    let base = "one\ntwo\nthree\n";
    let left = "one\nLEFT\nthree\n";
    let right = "one\nRIGHT\nthree\n";
    let result = merge3_text(base, left, right, "left.txt", "right.txt");
    assert!(!result.clean);
    assert_eq!(result.conflicts, 1);
    assert!(result.text.contains("<<<<<<< left.txt"), "{}", result.text);
    assert!(result.text.contains("LEFT"));
    assert!(result.text.contains("======="));
    assert!(result.text.contains("RIGHT"));
    assert!(result.text.contains(">>>>>>> right.txt"));
}

#[test]
fn merge3_identical_change_on_both_sides_is_clean() {
    let result = merge3_text("a\nb\n", "a\nB\n", "a\nB\n", "l", "r");
    assert!(result.clean);
    assert_eq!(result.text, "a\nB\n");
}

#[test]
fn unified_diff_and_ignore_options() {
    let opts = TextDiffOptions::new();
    let diff = unified_diff("a\nb\nc\n", "a\nB\nc\n", "left", "right", &opts);
    assert!(diff.starts_with("--- left\n+++ right\n"), "{diff}");
    assert!(diff.contains("@@ -1,3 +1,3 @@"), "{diff}");
    assert!(diff.contains("-b\n+B\n"), "{diff}");

    assert_eq!(unified_diff("same\n", "same\n", "l", "r", &opts), "");

    let ws = TextDiffOptions {
        ignore_whitespace: true,
        ..TextDiffOptions::new()
    };
    assert!(text_diff_stats("a  b\n", "a b\n", &ws).is_identical());
    assert!(!text_diff_stats("a  b\n", "a b\n", &opts).is_identical());

    let case = TextDiffOptions {
        ignore_case: true,
        ..TextDiffOptions::new()
    };
    assert!(text_diff_stats("Hello\n", "hello\n", &case).is_identical());
}

#[test]
fn large_file_streaming_diff() {
    let dir = TempDir::new("large");
    let mut left = String::new();
    let mut right = String::new();
    for i in 0..20_000 {
        left.push_str(&format!("line {i}\n"));
        if i % 100 == 0 {
            right.push_str(&format!("line {i} edited\n"));
        } else {
            right.push_str(&format!("line {i}\n"));
        }
    }
    let lp = dir.write("left.log", &left);
    let rp = dir.write("right.log", &right);

    assert_eq!(hash_lines_streaming(&lp).unwrap().len(), 20_000);
    let stats = diff_large_files(&lp, &rp, Duration::from_secs(10)).unwrap();
    assert_eq!(stats.left_lines, 20_000);
    assert_eq!(stats.added_lines, 200);
    assert_eq!(stats.removed_lines, 200);
    assert_eq!(stats.unchanged_lines, 19_800);
    assert!(stats.similarity > 0.98);
}

/// Heavier synthetic check, run manually:
/// `cargo test -p diffviet-core -- --ignored large_synthetic`
#[test]
#[ignore = "generates 200k lines; run manually"]
fn large_synthetic_200k_lines() {
    let dir = TempDir::new("large-200k");
    let mut left = String::new();
    let mut right = String::new();
    for i in 0..200_000 {
        left.push_str(&format!("line {i} payload payload\n"));
        if i % 20 == 0 {
            right.push_str(&format!("line {i} changed payload\n"));
        } else {
            right.push_str(&format!("line {i} payload payload\n"));
        }
    }
    let lp = dir.write("left.log", &left);
    let rp = dir.write("right.log", &right);
    let stats = diff_large_files(&lp, &rp, Duration::from_secs(30)).unwrap();
    assert_eq!(stats.added_lines, 10_000);
    assert_eq!(stats.removed_lines, 10_000);
}

#[test]
fn large_diff_progress_and_cancel() {
    use std::sync::atomic::{AtomicBool, Ordering};

    use diffviet_core::large::{diff_large_files_with_progress, LargePhase};
    use diffviet_core::CoreError;

    let dir = TempDir::new("large-progress");
    // >8192 lines so mid-read progress/cancel checkpoints actually fire.
    let mut left = String::new();
    let mut right = String::new();
    for i in 0..20_000 {
        left.push_str(&format!("line {i}\n"));
        if i == 19_999 {
            right.push_str("changed\n");
        } else {
            right.push_str(&format!("line {i}\n"));
        }
    }
    let lp = dir.write("left.log", &left);
    let rp = dir.write("right.log", &right);

    let cancel = AtomicBool::new(false);
    let mut phases = Vec::new();
    let mut last_fraction = 0.0f64;
    let stats = diff_large_files_with_progress(
        &lp,
        &rp,
        Duration::from_secs(10),
        &cancel,
        &mut |progress| {
            phases.push(progress.phase);
            if let Some(fraction) = progress.fraction() {
                assert!(fraction >= last_fraction, "progress must not go backwards");
                last_fraction = fraction;
            }
        },
    )
    .unwrap();
    assert_eq!(stats.added_lines, 1);
    assert_eq!(stats.removed_lines, 1);
    assert!(phases.contains(&LargePhase::ReadingLeft));
    assert!(phases.contains(&LargePhase::ReadingRight));
    assert_eq!(phases.last(), Some(&LargePhase::Done));
    assert_eq!(last_fraction, 1.0);

    // Pre-set cancel flag: stops before producing stats.
    let cancelled = AtomicBool::new(true);
    let err =
        diff_large_files_with_progress(&lp, &rp, Duration::from_secs(10), &cancelled, &mut |_| {})
            .unwrap_err();
    assert!(matches!(err, CoreError::Cancelled));

    // Cancel flipped from inside the progress callback (the UI path).
    let flip = AtomicBool::new(false);
    let err = diff_large_files_with_progress(&lp, &rp, Duration::from_secs(10), &flip, &mut |_| {
        flip.store(true, Ordering::Relaxed);
    })
    .unwrap_err();
    assert!(matches!(err, CoreError::Cancelled));
}

#[test]
fn read_lines_range_pages_through_file() {
    use diffviet_core::large::read_lines_range;

    let dir = TempDir::new("line-chunk");
    let path = dir.write("a.txt", "one\ntwo\r\nthree\nfour\nfive");
    let first = read_lines_range(&path, 0, 2).unwrap();
    assert_eq!(first.lines, vec!["one", "two"]);
    assert!(first.has_more);
    let rest = read_lines_range(&path, 2, 100).unwrap();
    assert_eq!(rest.start_line, 2);
    assert_eq!(rest.lines, vec!["three", "four", "five"]);
    assert!(!rest.has_more);
    let past_end = read_lines_range(&path, 99, 10).unwrap();
    assert!(past_end.lines.is_empty());
    assert!(!past_end.has_more);
    // max_lines is clamped, never zero.
    let clamped = read_lines_range(&path, 0, 0).unwrap();
    assert_eq!(clamped.lines.len(), 1);
}
