//! `diffviet` CLI (feature 71) — thin shell over diffviet-core.
//!
//! Exit codes (like GNU diff): 0 = identical / clean, 1 = differences or
//! conflicts found, 2 = error (bad arguments, unreadable input, ...).

use std::fs;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use diffviet_core::large::{diff_large_files, DEFAULT_DEADLINE};
use diffviet_core::{
    compare_trees, execute_sync, merge3_files, plan_sync, scan_tree, text_diff_stats, unified_diff,
    TextDiffOptions,
};

const USAGE: &str = "\
diffviet — privacy-first local diff (no network, never deletes files)

USAGE:
    diffviet [OPTIONS] <left> <right>          Diff two files or two folders
    diffviet sync [OPTIONS] <left> <right>     Two-way folder sync (dry-run by default)
    diffviet merge3 <base> <left> <right>      Three-way merge to stdout

OPTIONS (diff):
    --stat                 Print line/file statistics instead of the diff body
    --ignore-whitespace    Ignore whitespace differences in text files
    --ignore-case          Ignore case differences in text files
    --large                Stream-hash line diff for very large text files
    --json                 Machine-readable JSON output

OPTIONS (sync):
    --dry-run              Show the plan, write nothing (default)
    --apply                Execute the plan (overwrites keep a .bak backup)
    --json                 Machine-readable JSON output

EXIT CODES:
    0  identical / clean merge / nothing to sync
    1  differences found, sync actions pending, or merge conflicts
    2  error
";

#[derive(Default)]
struct Options {
    stat: bool,
    ignore_whitespace: bool,
    ignore_case: bool,
    large: bool,
    json: bool,
    apply: bool,
    positional: Vec<PathBuf>,
}

fn parse_args(args: &[String]) -> Result<Options, String> {
    let mut opts = Options::default();
    for arg in args {
        match arg.as_str() {
            "--stat" => opts.stat = true,
            "--ignore-whitespace" | "-w" => opts.ignore_whitespace = true,
            "--ignore-case" | "-i" => opts.ignore_case = true,
            "--large" => opts.large = true,
            "--json" => opts.json = true,
            "--dry-run" => opts.apply = false,
            "--apply" => opts.apply = true,
            other if other.starts_with('-') && other.len() > 1 => {
                return Err(format!("unknown option: {other}"));
            }
            other => opts.positional.push(PathBuf::from(other)),
        }
    }
    Ok(opts)
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(code) => ExitCode::from(code),
        Err(message) => {
            eprintln!("diffviet: {message}");
            ExitCode::from(2)
        }
    }
}

fn run(args: &[String]) -> Result<u8, String> {
    match args.first().map(String::as_str) {
        None | Some("--help") | Some("-h") | Some("help") => {
            print!("{USAGE}");
            Ok(0)
        }
        Some("--version") | Some("-V") => {
            println!("diffviet {}", env!("CARGO_PKG_VERSION"));
            Ok(0)
        }
        Some("sync") => {
            let opts = parse_args(&args[1..])?;
            let (left, right) = two_paths(&opts, "sync <left> <right>")?;
            cmd_sync(&left, &right, &opts)
        }
        Some("merge3") => {
            let opts = parse_args(&args[1..])?;
            if opts.positional.len() != 3 {
                return Err("usage: diffviet merge3 <base> <left> <right>".to_string());
            }
            cmd_merge3(
                &opts.positional[0],
                &opts.positional[1],
                &opts.positional[2],
            )
        }
        Some(_) => {
            let opts = parse_args(args)?;
            let (left, right) = two_paths(&opts, "<left> <right>")?;
            cmd_diff(&left, &right, &opts)
        }
    }
}

fn two_paths(opts: &Options, usage: &str) -> Result<(PathBuf, PathBuf), String> {
    if opts.positional.len() != 2 {
        return Err(format!("usage: diffviet {usage}"));
    }
    Ok((opts.positional[0].clone(), opts.positional[1].clone()))
}

fn cmd_diff(left: &Path, right: &Path, opts: &Options) -> Result<u8, String> {
    let left_meta = fs::metadata(left).map_err(|e| format!("{}: {e}", left.display()))?;
    let right_meta = fs::metadata(right).map_err(|e| format!("{}: {e}", right.display()))?;

    if left_meta.is_dir() && right_meta.is_dir() {
        return cmd_diff_dirs(left, right, opts);
    }
    if left_meta.is_file() && right_meta.is_file() {
        return cmd_diff_files(left, right, opts);
    }
    Err(format!(
        "cannot compare {} and {}: one is a file and the other is a folder",
        left.display(),
        right.display()
    ))
}

fn cmd_diff_dirs(left: &Path, right: &Path, opts: &Options) -> Result<u8, String> {
    let left_scan = scan_tree(left).map_err(|e| e.to_string())?;
    let right_scan = scan_tree(right).map_err(|e| e.to_string())?;
    for warning in left_scan.warnings.iter().chain(&right_scan.warnings) {
        eprintln!("diffviet: warning: {warning}");
    }
    let diff = compare_trees(&left_scan, &right_scan);

    if opts.json {
        let value = serde_json::json!({
            "only_left": diff.only_left,
            "only_right": diff.only_right,
            "changed": diff.changed,
            "same": diff.same,
            "identical": diff.is_identical(),
        });
        println!("{}", serde_json::to_string_pretty(&value).unwrap());
    } else if opts.stat {
        println!(
            "only-left {}  only-right {}  changed {}  same {}",
            diff.only_left.len(),
            diff.only_right.len(),
            diff.changed.len(),
            diff.same.len()
        );
    } else {
        for p in &diff.only_left {
            println!("Only in {}: {}", left.display(), p.display());
        }
        for p in &diff.only_right {
            println!("Only in {}: {}", right.display(), p.display());
        }
        for p in &diff.changed {
            println!("Files differ: {}", p.display());
        }
    }
    Ok(if diff.is_identical() { 0 } else { 1 })
}

fn is_binary(bytes: &[u8]) -> bool {
    bytes.iter().take(8192).any(|&b| b == 0)
}

fn cmd_diff_files(left: &Path, right: &Path, opts: &Options) -> Result<u8, String> {
    if opts.large {
        let stats = diff_large_files(left, right, DEFAULT_DEADLINE).map_err(|e| e.to_string())?;
        if opts.json {
            println!("{}", serde_json::to_string_pretty(&stats).unwrap());
        } else {
            println!(
                "left {} lines, right {} lines, +{} -{} ={} similarity {:.4}{}",
                stats.left_lines,
                stats.right_lines,
                stats.added_lines,
                stats.removed_lines,
                stats.unchanged_lines,
                stats.similarity,
                if stats.deadline_exceeded {
                    " (deadline exceeded, approximate)"
                } else {
                    ""
                }
            );
        }
        return Ok(if stats.is_identical() { 0 } else { 1 });
    }

    let left_bytes = fs::read(left).map_err(|e| format!("{}: {e}", left.display()))?;
    let right_bytes = fs::read(right).map_err(|e| format!("{}: {e}", right.display()))?;

    if is_binary(&left_bytes) || is_binary(&right_bytes) {
        let identical = left_bytes == right_bytes;
        if opts.json {
            println!(
                "{}",
                serde_json::json!({"binary": true, "identical": identical})
            );
        } else if !identical {
            println!(
                "Binary files {} and {} differ",
                left.display(),
                right.display()
            );
        }
        return Ok(if identical { 0 } else { 1 });
    }

    let left_text = String::from_utf8_lossy(&left_bytes);
    let right_text = String::from_utf8_lossy(&right_bytes);
    let diff_opts = TextDiffOptions {
        ignore_whitespace: opts.ignore_whitespace,
        ignore_case: opts.ignore_case,
        ..TextDiffOptions::new()
    };
    let stats = text_diff_stats(&left_text, &right_text, &diff_opts);

    if opts.json {
        println!("{}", serde_json::to_string_pretty(&stats).unwrap());
    } else if opts.stat {
        println!(
            "+{} -{} ={} (left {} lines, right {} lines)",
            stats.added_lines,
            stats.removed_lines,
            stats.unchanged_lines,
            stats.left_lines,
            stats.right_lines
        );
    } else if !stats.is_identical() {
        print!(
            "{}",
            unified_diff(
                &left_text,
                &right_text,
                &left.display().to_string(),
                &right.display().to_string(),
                &diff_opts,
            )
        );
    }
    Ok(if stats.is_identical() { 0 } else { 1 })
}

fn cmd_sync(left: &Path, right: &Path, opts: &Options) -> Result<u8, String> {
    let left_scan = scan_tree(left).map_err(|e| e.to_string())?;
    let right_scan = scan_tree(right).map_err(|e| e.to_string())?;
    for warning in left_scan.warnings.iter().chain(&right_scan.warnings) {
        eprintln!("diffviet: warning: {warning}");
    }
    // No persisted baseline yet: differing files become conflicts instead of
    // guessing a winner. Baseline storage is future work.
    let plan = plan_sync(&left_scan, &right_scan, None);
    let report = execute_sync(&plan, left, right, opts.apply).map_err(|e| e.to_string())?;

    if opts.json {
        let value = serde_json::json!({
            "dry_run": report.dry_run,
            "actions": plan.actions,
            "unchanged": plan.unchanged,
            "copied": report.copied,
            "backups": report.backups,
            "skipped_conflicts": report.skipped_conflicts,
        });
        println!("{}", serde_json::to_string_pretty(&value).unwrap());
    } else {
        for action in &plan.actions {
            match action {
                diffviet_core::SyncAction::CopyLeftToRight { path } => {
                    println!("copy {} -> {}", path.display(), right.display())
                }
                diffviet_core::SyncAction::CopyRightToLeft { path } => {
                    println!("copy {} -> {}", path.display(), left.display())
                }
                diffviet_core::SyncAction::Conflict { path, reason } => {
                    println!("conflict {}: {reason}", path.display())
                }
            }
        }
        println!(
            "{}: {} copied, {} conflicts skipped, {} unchanged{}",
            if report.dry_run { "dry-run" } else { "applied" },
            report.copied.len(),
            report.skipped_conflicts.len(),
            plan.unchanged,
            if report.dry_run && !plan.is_noop() {
                " (re-run with --apply to execute)"
            } else {
                ""
            }
        );
    }
    // Pending actions in dry-run, or unresolved conflicts, count as
    // "differences" (1); a fully applied, conflict-free sync is 0.
    let pending = report.dry_run && !plan.is_noop();
    let conflicts = !report.skipped_conflicts.is_empty();
    Ok(if pending || conflicts { 1 } else { 0 })
}

fn cmd_merge3(base: &Path, left: &Path, right: &Path) -> Result<u8, String> {
    let result = merge3_files(base, left, right).map_err(|e| e.to_string())?;
    print!("{}", result.text);
    if !result.clean {
        eprintln!("diffviet: {} conflict(s)", result.conflicts);
    }
    Ok(if result.clean { 0 } else { 1 })
}
