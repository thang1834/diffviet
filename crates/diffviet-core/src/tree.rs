//! Recursive folder scanning and two-tree comparison (feature 66).
//!
//! Safety rules:
//! - Symlinks whose canonical target lies outside the scanned root are
//!   skipped and reported in [`TreeScan::warnings`]; they are never followed.
//! - Symlinks pointing inside the root are followed, with a visited-set of
//!   canonical directories so symlink cycles cannot loop forever.
//! - Special files (FIFOs, sockets, devices) are skipped with a warning.
//! - Unreadable entries produce warnings instead of aborting the scan;
//!   only a missing/unreadable root is a hard error.

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Component, Path, PathBuf};

use serde::Serialize;

use crate::error::{CoreError, Result};
use crate::hash;

/// One regular file found during a scan, keyed by path relative to the root.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FileEntry {
    pub size: u64,
    /// FNV-1a 64 content hash, serialized as hex so JSON consumers
    /// (JavaScript) do not lose integer precision.
    #[serde(serialize_with = "serialize_hash_hex")]
    pub hash: u64,
}

fn serialize_hash_hex<S: serde::Serializer>(
    hash: &u64,
    s: S,
) -> std::result::Result<S::Ok, S::Error> {
    s.serialize_str(&format!("{hash:016x}"))
}

/// Result of scanning one folder tree.
#[derive(Debug, Clone, Default, Serialize)]
pub struct TreeScan {
    /// Relative path -> entry. BTreeMap keeps iteration deterministic.
    pub entries: BTreeMap<PathBuf, FileEntry>,
    /// Non-fatal problems: escaping symlinks, unreadable entries, cycles.
    pub warnings: Vec<String>,
}

impl TreeScan {
    /// Baseline map (relative path -> hash) for two-way sync planning.
    pub fn baseline(&self) -> BTreeMap<PathBuf, u64> {
        self.entries
            .iter()
            .map(|(p, e)| (p.clone(), e.hash))
            .collect()
    }
}

/// Comparison of two scanned trees.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct TreeDiff {
    pub only_left: Vec<PathBuf>,
    pub only_right: Vec<PathBuf>,
    /// Present on both sides but size or content hash differs.
    pub changed: Vec<PathBuf>,
    pub same: Vec<PathBuf>,
}

impl TreeDiff {
    pub fn is_identical(&self) -> bool {
        self.only_left.is_empty() && self.only_right.is_empty() && self.changed.is_empty()
    }
}

/// Scan `root` recursively, hashing every regular file by streaming it.
pub fn scan_tree(root: &Path) -> Result<TreeScan> {
    let canonical_root = fs::canonicalize(root).map_err(|e| CoreError::io(root, e))?;
    if !canonical_root.is_dir() {
        return Err(CoreError::InvalidInput(format!(
            "{} is not a folder",
            root.display()
        )));
    }

    let mut scan = TreeScan::default();
    let mut visited_dirs: HashSet<PathBuf> = HashSet::new();
    visited_dirs.insert(canonical_root.clone());
    // Stack of (absolute dir to read, relative prefix). Iterative to avoid
    // recursion-depth limits on deep trees.
    let mut stack: Vec<(PathBuf, PathBuf)> = vec![(canonical_root.clone(), PathBuf::new())];

    while let Some((dir, rel_prefix)) = stack.pop() {
        let read_dir = match fs::read_dir(&dir) {
            Ok(rd) => rd,
            Err(e) => {
                scan.warnings
                    .push(format!("cannot read folder {}: {e}", dir.display()));
                continue;
            }
        };
        let mut children: Vec<PathBuf> = Vec::new();
        for entry in read_dir {
            match entry {
                Ok(e) => children.push(e.path()),
                Err(e) => scan
                    .warnings
                    .push(format!("cannot read entry in {}: {e}", dir.display())),
            }
        }
        children.sort();

        for path in children {
            let name = match path.file_name() {
                Some(n) => n.to_os_string(),
                None => continue,
            };
            let rel = rel_prefix.join(&name);
            let link_meta = match fs::symlink_metadata(&path) {
                Ok(m) => m,
                Err(e) => {
                    scan.warnings
                        .push(format!("cannot stat {}: {e}", path.display()));
                    continue;
                }
            };

            // Resolve symlinks only when the target stays inside the root.
            let effective = if link_meta.file_type().is_symlink() {
                match fs::canonicalize(&path) {
                    Ok(target) => {
                        if !target.starts_with(&canonical_root) {
                            scan.warnings.push(format!(
                                "skipped symlink {} -> {} (target outside scanned root)",
                                rel.display(),
                                target.display()
                            ));
                            continue;
                        }
                        target
                    }
                    Err(e) => {
                        scan.warnings
                            .push(format!("skipped broken symlink {}: {e}", rel.display()));
                        continue;
                    }
                }
            } else {
                path.clone()
            };

            let meta = match fs::metadata(&effective) {
                Ok(m) => m,
                Err(e) => {
                    scan.warnings
                        .push(format!("cannot stat {}: {e}", path.display()));
                    continue;
                }
            };

            if meta.is_dir() {
                let canonical = fs::canonicalize(&effective).unwrap_or(effective.clone());
                if !visited_dirs.insert(canonical) {
                    scan.warnings.push(format!(
                        "skipped folder {} (already visited; symlink cycle?)",
                        rel.display()
                    ));
                    continue;
                }
                stack.push((effective, rel));
            } else if meta.is_file() {
                match hash::hash_file(&effective) {
                    Ok((hash, size)) => {
                        scan.entries.insert(rel, FileEntry { size, hash });
                    }
                    Err(e) => scan
                        .warnings
                        .push(format!("cannot read {}: {e}", rel.display())),
                }
            } else {
                scan.warnings.push(format!(
                    "skipped special file {} (not a regular file or folder)",
                    rel.display()
                ));
            }
        }
    }
    Ok(scan)
}

/// Compare two scans. Pure function over scan results; no filesystem access.
pub fn compare_trees(left: &TreeScan, right: &TreeScan) -> TreeDiff {
    let mut diff = TreeDiff::default();
    for (rel, l) in &left.entries {
        match right.entries.get(rel) {
            None => diff.only_left.push(rel.clone()),
            Some(r) => {
                if l.size == r.size && l.hash == r.hash {
                    diff.same.push(rel.clone());
                } else {
                    diff.changed.push(rel.clone());
                }
            }
        }
    }
    for rel in right.entries.keys() {
        if !left.entries.contains_key(rel) {
            diff.only_right.push(rel.clone());
        }
    }
    diff
}

/// Validate that joining `rel` onto `root` cannot escape `root`.
///
/// Rejects absolute paths and any `..` component lexically. This is the
/// check applied to every destination path before sync writes; it does not
/// touch the filesystem, so it also works for paths that do not exist yet.
/// Note: a symlink *inside* the root pointing outside could still redirect
/// a write; sync execution re-checks the canonical parent directory.
pub fn validate_within(root: &Path, rel: &Path) -> Result<PathBuf> {
    if rel.is_absolute() {
        return Err(CoreError::PathEscapesRoot {
            path: rel.to_path_buf(),
            root: root.to_path_buf(),
        });
    }
    for component in rel.components() {
        match component {
            Component::Normal(_) | Component::CurDir => {}
            _ => {
                return Err(CoreError::PathEscapesRoot {
                    path: rel.to_path_buf(),
                    root: root.to_path_buf(),
                });
            }
        }
    }
    Ok(root.join(rel))
}
