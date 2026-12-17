//! Two-way folder synchronization planning and execution (feature 66).
//!
//! Safety model, deliberately conservative:
//! - Planning is pure and side-effect free; execution is dry-run unless
//!   `confirm == true`.
//! - Files are NEVER deleted. A file deleted on one side is reported as a
//!   conflict for a human to resolve, not propagated.
//! - Overwriting an existing destination first renames it to `<name>.bak`
//!   (or `.bak.1`, `.bak.2`, ... if taken — backups are never overwritten).
//! - Every destination is validated to stay inside its root, including a
//!   canonical-parent check so an in-tree symlink cannot redirect a write
//!   outside the root.
//!
//! Without a baseline, a file that differs on both sides is always a
//! conflict: mtimes are not trusted to decide which side "wins". With a
//! baseline (relative path -> hash from the last successful sync), the
//! side that changed relative to the baseline wins; if both changed to
//! different content it is a conflict.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::error::{CoreError, Result};
use crate::tree::{validate_within, TreeScan};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum SyncAction {
    CopyLeftToRight {
        path: PathBuf,
    },
    CopyRightToLeft {
        path: PathBuf,
    },
    /// Needs a human decision; execution skips these.
    Conflict {
        path: PathBuf,
        reason: String,
    },
}

impl SyncAction {
    pub fn path(&self) -> &Path {
        match self {
            SyncAction::CopyLeftToRight { path }
            | SyncAction::CopyRightToLeft { path }
            | SyncAction::Conflict { path, .. } => path,
        }
    }
    pub fn is_conflict(&self) -> bool {
        matches!(self, SyncAction::Conflict { .. })
    }
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct SyncPlan {
    pub actions: Vec<SyncAction>,
    /// Files already identical on both sides.
    pub unchanged: usize,
}

impl SyncPlan {
    pub fn copies(&self) -> impl Iterator<Item = &SyncAction> {
        self.actions.iter().filter(|a| !a.is_conflict())
    }
    pub fn conflicts(&self) -> impl Iterator<Item = &SyncAction> {
        self.actions.iter().filter(|a| a.is_conflict())
    }
    pub fn is_noop(&self) -> bool {
        self.actions.is_empty()
    }
}

/// Build a sync plan from two scans and an optional baseline
/// (relative path -> content hash at last sync; see [`TreeScan::baseline`]).
pub fn plan_sync(
    left: &TreeScan,
    right: &TreeScan,
    baseline: Option<&BTreeMap<PathBuf, u64>>,
) -> SyncPlan {
    let mut plan = SyncPlan::default();
    let mut all_paths: Vec<&PathBuf> = left.entries.keys().chain(right.entries.keys()).collect();
    all_paths.sort();
    all_paths.dedup();

    for rel in all_paths {
        let l = left.entries.get(rel);
        let r = right.entries.get(rel);
        let base_hash = baseline.and_then(|b| b.get(rel)).copied();

        match (l, r) {
            (Some(l), Some(r)) => {
                if l.hash == r.hash && l.size == r.size {
                    plan.unchanged += 1;
                    continue;
                }
                match base_hash {
                    None => plan.actions.push(SyncAction::Conflict {
                        path: rel.clone(),
                        reason: "differs on both sides and no baseline is available".to_string(),
                    }),
                    Some(base) => {
                        let left_changed = l.hash != base;
                        let right_changed = r.hash != base;
                        match (left_changed, right_changed) {
                            (true, false) => plan
                                .actions
                                .push(SyncAction::CopyLeftToRight { path: rel.clone() }),
                            (false, true) => plan
                                .actions
                                .push(SyncAction::CopyRightToLeft { path: rel.clone() }),
                            // (false,false) cannot happen: hashes differ.
                            _ => plan.actions.push(SyncAction::Conflict {
                                path: rel.clone(),
                                reason: "changed on both sides since baseline".to_string(),
                            }),
                        }
                    }
                }
            }
            (Some(l), None) => match base_hash {
                // Existed at baseline, now missing on the right: deletion is
                // never propagated automatically.
                Some(base) if l.hash == base => plan.actions.push(SyncAction::Conflict {
                    path: rel.clone(),
                    reason: "deleted on right side; deletions are not propagated".to_string(),
                }),
                Some(_) => plan.actions.push(SyncAction::Conflict {
                    path: rel.clone(),
                    reason: "changed on left and deleted on right since baseline".to_string(),
                }),
                None => plan
                    .actions
                    .push(SyncAction::CopyLeftToRight { path: rel.clone() }),
            },
            (None, Some(r)) => match base_hash {
                Some(base) if r.hash == base => plan.actions.push(SyncAction::Conflict {
                    path: rel.clone(),
                    reason: "deleted on left side; deletions are not propagated".to_string(),
                }),
                Some(_) => plan.actions.push(SyncAction::Conflict {
                    path: rel.clone(),
                    reason: "changed on right and deleted on left since baseline".to_string(),
                }),
                None => plan
                    .actions
                    .push(SyncAction::CopyRightToLeft { path: rel.clone() }),
            },
            (None, None) => unreachable!("path came from one of the scans"),
        }
    }
    plan
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct SyncReport {
    /// True when nothing was written because `confirm` was false.
    pub dry_run: bool,
    /// Relative paths copied (or that would be copied in dry-run).
    pub copied: Vec<PathBuf>,
    /// Backup files created before overwriting, as paths relative to the
    /// destination root.
    pub backups: Vec<PathBuf>,
    /// Conflicts left untouched for a human.
    pub skipped_conflicts: Vec<PathBuf>,
}

/// Execute a plan. With `confirm == false` this is a pure dry-run: it
/// validates destinations but writes nothing.
pub fn execute_sync(
    plan: &SyncPlan,
    left_root: &Path,
    right_root: &Path,
    confirm: bool,
) -> Result<SyncReport> {
    let mut report = SyncReport {
        dry_run: !confirm,
        ..Default::default()
    };
    for action in &plan.actions {
        match action {
            SyncAction::Conflict { path, .. } => {
                report.skipped_conflicts.push(path.clone());
            }
            SyncAction::CopyLeftToRight { path } => {
                copy_one(left_root, right_root, path, confirm, &mut report)?;
            }
            SyncAction::CopyRightToLeft { path } => {
                copy_one(right_root, left_root, path, confirm, &mut report)?;
            }
        }
    }
    Ok(report)
}

fn copy_one(
    src_root: &Path,
    dst_root: &Path,
    rel: &Path,
    confirm: bool,
    report: &mut SyncReport,
) -> Result<()> {
    let src = validate_within(src_root, rel)?;
    let dst = validate_within(dst_root, rel)?;
    if !confirm {
        report.copied.push(rel.to_path_buf());
        return Ok(());
    }

    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| CoreError::io(parent, e))?;
        // Re-check after creating parents: if any component of the parent
        // chain is a symlink to outside the root, refuse to write.
        let canonical_root = fs::canonicalize(dst_root).map_err(|e| CoreError::io(dst_root, e))?;
        let canonical_parent = fs::canonicalize(parent).map_err(|e| CoreError::io(parent, e))?;
        if !canonical_parent.starts_with(&canonical_root) {
            return Err(CoreError::PathEscapesRoot {
                path: dst.clone(),
                root: dst_root.to_path_buf(),
            });
        }
    }

    // Never destroy the previous destination: rename it to a backup first.
    let mut backup_path: Option<PathBuf> = None;
    if dst.exists() {
        let backup = next_backup_path(&dst);
        fs::rename(&dst, &backup).map_err(|e| CoreError::io(&dst, e))?;
        if let Ok(rel_backup) = backup.strip_prefix(dst_root) {
            report.backups.push(rel_backup.to_path_buf());
        }
        backup_path = Some(backup);
    }

    match fs::copy(&src, &dst) {
        Ok(_) => {
            report.copied.push(rel.to_path_buf());
            Ok(())
        }
        Err(e) => {
            // Best effort: put the original back so a failed copy does not
            // leave the destination missing.
            if let Some(backup) = backup_path {
                let _ = fs::rename(&backup, &dst);
            }
            Err(CoreError::io(&src, e))
        }
    }
}

/// `<file>.bak`, then `<file>.bak.1`, `.bak.2`, ... — first name not taken.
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
