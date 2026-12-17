# diffviet CLI (feature 71)

Privacy-first local diff tool built on `crates/diffviet-core`. No network
calls, never deletes files.

## Build & run

```bash
export PATH="$HOME/.cargo/bin:$PATH"
cd apps/cli
cargo build --release        # binary: target/release/diffviet
./target/release/diffviet --help
```

## Usage

```bash
# Diff two text files (unified diff on stdout)
diffviet old.txt new.txt

# Statistics only, ignore whitespace/case
diffviet --stat --ignore-whitespace --ignore-case old.txt new.txt

# Very large text files: streaming line-hash diff with a deadline
diffviet --large huge-left.log huge-right.log

# Diff two folders recursively (symlinks escaping a root are skipped)
diffviet folder-a folder-b
diffviet --json folder-a folder-b

# Two-way folder sync: dry-run is the default, --apply executes.
# Overwrites keep a .bak backup; files are never deleted; a file that
# differs on both sides is a conflict (no baseline is persisted yet).
diffviet sync folder-a folder-b
diffviet sync --apply folder-a folder-b

# Three-way merge to stdout (conflict markers on overlapping edits)
diffviet merge3 base.txt left.txt right.txt > merged.txt
```

## Exit codes

| Code | Meaning |
|------|---------|
| 0 | Identical / clean merge / nothing to sync |
| 1 | Differences found, sync actions pending (dry-run), or merge conflicts |
| 2 | Error (bad arguments, unreadable input, file vs folder mismatch) |

Binary files are detected by a NUL byte in the first 8 KiB and reported as
`Binary files ... differ` instead of a text diff.
