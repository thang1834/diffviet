use std::fs;
use std::path::PathBuf;
use std::process::{Command, Output};

struct TempDir(PathBuf);

impl TempDir {
    fn new(tag: &str) -> Self {
        let dir = std::env::temp_dir().join(format!(
            "diffviet-cli-test-{tag}-{}-{:?}",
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
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn run(args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_diffviet"))
        .args(args)
        .output()
        .unwrap()
}

fn stdout(out: &Output) -> String {
    String::from_utf8_lossy(&out.stdout).into_owned()
}

#[test]
fn exit_0_identical_files() {
    let dir = TempDir::new("identical");
    let a = dir.write("a.txt", "same\n");
    let b = dir.write("b.txt", "same\n");
    let out = run(&[a.to_str().unwrap(), b.to_str().unwrap()]);
    assert_eq!(out.status.code(), Some(0));
    assert_eq!(stdout(&out), "");
}

#[test]
fn exit_1_different_files_unified_diff() {
    let dir = TempDir::new("different");
    let a = dir.write("a.txt", "one\ntwo\nthree\n");
    let b = dir.write("b.txt", "one\nTWO\nthree\n");
    let out = run(&[a.to_str().unwrap(), b.to_str().unwrap()]);
    assert_eq!(out.status.code(), Some(1));
    let text = stdout(&out);
    assert!(text.contains("-two\n+TWO\n"), "{text}");
    assert!(text.contains("@@"), "{text}");
}

#[test]
fn exit_2_missing_file_and_bad_args() {
    let dir = TempDir::new("errors");
    let a = dir.write("a.txt", "x\n");
    let missing = dir.0.join("nope.txt");
    let out = run(&[a.to_str().unwrap(), missing.to_str().unwrap()]);
    assert_eq!(out.status.code(), Some(2));

    let out = run(&["--bogus", a.to_str().unwrap(), a.to_str().unwrap()]);
    assert_eq!(out.status.code(), Some(2));

    let out = run(&[a.to_str().unwrap()]);
    assert_eq!(out.status.code(), Some(2));
}

#[test]
fn ignore_whitespace_and_case_flags() {
    let dir = TempDir::new("ignore");
    let a = dir.write("a.txt", "Hello   World\n");
    let b = dir.write("b.txt", "hello world\n");
    let out = run(&[
        "--ignore-whitespace",
        "--ignore-case",
        a.to_str().unwrap(),
        b.to_str().unwrap(),
    ]);
    assert_eq!(out.status.code(), Some(0), "{}", stdout(&out));
}

#[test]
fn folder_diff_and_stat() {
    let left = TempDir::new("folders-left");
    let right = TempDir::new("folders-right");
    left.write("same.txt", "s\n");
    right.write("same.txt", "s\n");
    left.write("only.txt", "l\n");
    let out = run(&[
        "--stat",
        left.0.to_str().unwrap(),
        right.0.to_str().unwrap(),
    ]);
    assert_eq!(out.status.code(), Some(1));
    assert!(stdout(&out).contains("only-left 1"), "{}", stdout(&out));
}

#[test]
fn sync_dry_run_then_apply() {
    let left = TempDir::new("sync-left");
    let right = TempDir::new("sync-right");
    left.write("new.txt", "data\n");

    let out = run(&[
        "sync",
        "--dry-run",
        left.0.to_str().unwrap(),
        right.0.to_str().unwrap(),
    ]);
    assert_eq!(out.status.code(), Some(1), "pending actions = differences");
    assert!(!right.0.join("new.txt").exists());

    let out = run(&[
        "sync",
        "--apply",
        left.0.to_str().unwrap(),
        right.0.to_str().unwrap(),
    ]);
    assert_eq!(out.status.code(), Some(0), "{}", stdout(&out));
    assert_eq!(
        fs::read_to_string(right.0.join("new.txt")).unwrap(),
        "data\n"
    );

    // Second sync is a no-op.
    let out = run(&["sync", left.0.to_str().unwrap(), right.0.to_str().unwrap()]);
    assert_eq!(out.status.code(), Some(0));
}

#[test]
fn merge3_clean_and_conflict_exit_codes() {
    let dir = TempDir::new("merge3");
    let base = dir.write("base.txt", "one\ntwo\nthree\n");
    let left = dir.write("left.txt", "ONE\ntwo\nthree\n");
    let right = dir.write("right.txt", "one\ntwo\nTHREE\n");
    let out = run(&[
        "merge3",
        base.to_str().unwrap(),
        left.to_str().unwrap(),
        right.to_str().unwrap(),
    ]);
    assert_eq!(out.status.code(), Some(0));
    assert_eq!(stdout(&out), "ONE\ntwo\nTHREE\n");

    let conflict = dir.write("conflict.txt", "one\nCHANGED\nthree\n");
    let left2 = dir.write("left2.txt", "one\nOTHER\nthree\n");
    let out = run(&[
        "merge3",
        base.to_str().unwrap(),
        left2.to_str().unwrap(),
        conflict.to_str().unwrap(),
    ]);
    assert_eq!(out.status.code(), Some(1));
    assert!(stdout(&out).contains("<<<<<<<"), "{}", stdout(&out));
}

#[test]
fn large_mode_stats() {
    let dir = TempDir::new("large");
    let mut a = String::new();
    let mut b = String::new();
    for i in 0..5_000 {
        a.push_str(&format!("line {i}\n"));
        b.push_str(&format!("line {}\n", if i == 42 { 9999 } else { i }));
    }
    let pa = dir.write("a.log", &a);
    let pb = dir.write("b.log", &b);
    let out = run(&["--large", pa.to_str().unwrap(), pb.to_str().unwrap()]);
    assert_eq!(out.status.code(), Some(1));
    assert!(stdout(&out).contains("+1 -1"), "{}", stdout(&out));
}
