// Desktop bridge (features 65-67, ADR-0008).
//
// The Tauri shell loads this same Nuxt frontend with
// `app.withGlobalTauri: true`, so the webview exposes
// `window.__TAURI__.core.invoke` / `window.__TAURI__.event.listen`
// without apps/web depending on @tauri-apps/api. In a normal browser
// `__TAURI__` is absent and the desktop pages explain that the feature
// needs the desktop app instead of failing.
//
// Command names and payload shapes mirror the Rust side exactly:
// apps/desktop/src-tauri/src/lib.rs (commands) and
// crates/diffviet-core (serde structs). File access and native dialogs
// are Rust commands; the frontend holds no fs/dialog plugin permissions.

export interface TauriBridge {
  core: {
    invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>
  }
  event: {
    listen: <T>(
      event: string,
      handler: (event: { payload: T }) => void,
    ) => Promise<() => void>
  }
}

interface TauriWindow {
  __TAURI__?: TauriBridge
  __TAURI_INTERNALS__?: unknown
}

/** The injected Tauri bridge, or null in a normal browser / during SSR. */
export function tauriBridge(env?: TauriWindow): TauriBridge | null {
  const target = env ?? (globalThis as TauriWindow)
  return target.__TAURI__ ?? null
}

/** True when running inside the DiffViet desktop (Tauri) shell. */
export function isDesktop(env?: TauriWindow): boolean {
  return tauriBridge(env) !== null
}

/** Invoke a Rust desktop command; throws a clear error on plain web. */
export async function desktopInvoke<T>(
  command: string,
  args?: Record<string, unknown>,
  env?: TauriWindow,
): Promise<T> {
  const bridge = tauriBridge(env)
  if (!bridge) {
    throw new Error('Tính năng này cần ứng dụng DiffViet Desktop (Tauri).')
  }
  return bridge.core.invoke<T>(command, args)
}

/** Event emitted by the large-file job command (feature 67). */
export const LARGE_PROGRESS_EVENT = 'large-diff-progress'

// --- Payload types mirroring the Rust serde structs ------------------------

export interface DesktopInfo {
  version: string
  os: string
}

export interface FileInfo {
  path: string
  size: number
  is_dir: boolean
}

export interface SavedFile {
  path: string
  bytes: number
  /** `.bak` backup of the previous content, when overwritten. */
  backup: string | null
}

export interface LineChunk {
  start_line: number
  lines: string[]
  has_more: boolean
}

export interface TreeDiff {
  only_left: string[]
  only_right: string[]
  changed: string[]
  same: string[]
}

export interface FolderDiffResult {
  diff: TreeDiff
  warnings: string[]
}

export type SyncAction =
  | { action: 'copy_left_to_right', path: string }
  | { action: 'copy_right_to_left', path: string }
  | { action: 'conflict', path: string, reason: string }

export interface SyncPlan {
  actions: SyncAction[]
  unchanged: number
}

export interface SyncReport {
  dry_run: boolean
  copied: string[]
  backups: string[]
  skipped_conflicts: string[]
}

export interface LargeDiffStats {
  left_lines: number
  right_lines: number
  added_lines: number
  removed_lines: number
  unchanged_lines: number
  similarity: number
  deadline_exceeded: boolean
  elapsed_ms: number
}

export type LargePhase = 'reading_left' | 'reading_right' | 'diffing' | 'done'

export interface LargeProgress {
  job_id: string
  phase: LargePhase
  bytes_read: number
  total_bytes: number
  lines: number
}

export interface Merge3FileResult {
  text: string
  conflicts: number
  clean: boolean
}

// --- Pure helpers (unit-tested in tests/desktop-utils.test.ts) -------------

export interface SyncPlanSummary {
  copyLeftToRight: number
  copyRightToLeft: number
  conflicts: number
  unchanged: number
  /** True when applying would copy at least one file. */
  hasCopies: boolean
}

export function summarizeSyncPlan(plan: SyncPlan): SyncPlanSummary {
  const summary: SyncPlanSummary = {
    copyLeftToRight: 0,
    copyRightToLeft: 0,
    conflicts: 0,
    unchanged: plan.unchanged,
    hasCopies: false,
  }
  for (const action of plan.actions) {
    if (action.action === 'copy_left_to_right') summary.copyLeftToRight++
    else if (action.action === 'copy_right_to_left') summary.copyRightToLeft++
    else summary.conflicts++
  }
  summary.hasCopies = summary.copyLeftToRight + summary.copyRightToLeft > 0
  return summary
}

/** Completion percent 0-100, or null when the total size is unknown. */
export function progressPercent(progress: LargeProgress): number | null {
  if (progress.phase === 'done') return 100
  if (!progress.total_bytes) return null
  const percent = (progress.bytes_read / progress.total_bytes) * 100
  return Math.min(100, Math.max(0, Math.round(percent)))
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = units[0]!
  for (let i = 1; i < units.length && value >= 1024; i++) {
    value /= 1024
    unit = units[i]!
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${unit}`
}

/** Last path segment for compact labels (handles / and \ separators). */
export function pathBasename(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '')
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  return index >= 0 ? trimmed.slice(index + 1) : trimmed
}
