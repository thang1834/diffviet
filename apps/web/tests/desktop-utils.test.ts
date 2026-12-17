// Node unit tests for the desktop bridge utils (features 65-67):
// Tauri detection, invoke guard on plain web, sync plan summary,
// progress percent, byte formatting. The Rust payload shapes these
// helpers consume are covered headlessly by cargo tests in
// apps/desktop/src-tauri (commands.rs) and crates/diffviet-core.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  desktopInvoke,
  formatBytes,
  isDesktop,
  pathBasename,
  progressPercent,
  summarizeSyncPlan,
  tauriBridge,
} from '../app/utils/desktop.ts'
import type { LargeProgress, SyncPlan, TauriBridge } from '../app/utils/desktop.ts'

const fakeBridge = (impl: TauriBridge['core']['invoke']): TauriBridge => ({
  core: { invoke: impl },
  event: { listen: async () => () => {} },
})

test('desktop: detection is false on plain web / SSR, true with __TAURI__', () => {
  assert.equal(isDesktop({}), false)
  assert.equal(tauriBridge({}), null)
  const bridge = fakeBridge(async () => null)
  assert.equal(isDesktop({ __TAURI__: bridge }), true)
  assert.equal(tauriBridge({ __TAURI__: bridge }), bridge)
})

test('desktop: invoke forwards command+args, plain web throws a clear error', async () => {
  const calls: Array<[string, unknown]> = []
  const bridge = fakeBridge(async (command, args) => {
    calls.push([command, args])
    return { ok: true }
  })
  const result = await desktopInvoke('sync_plan', { left: '/a', right: '/b' }, { __TAURI__: bridge })
  assert.deepEqual(result, { ok: true })
  assert.deepEqual(calls, [['sync_plan', { left: '/a', right: '/b' }]])
  await assert.rejects(
    () => desktopInvoke('sync_plan', {}, {}),
    /DiffViet Desktop/,
  )
})

test('desktop: sync plan summary counts copies/conflicts/unchanged', () => {
  const plan: SyncPlan = {
    unchanged: 7,
    actions: [
      { action: 'copy_left_to_right', path: 'a.txt' },
      { action: 'copy_left_to_right', path: 'sub/b.txt' },
      { action: 'copy_right_to_left', path: 'c.txt' },
      { action: 'conflict', path: 'd.txt', reason: 'differs on both sides' },
    ],
  }
  assert.deepEqual(summarizeSyncPlan(plan), {
    copyLeftToRight: 2,
    copyRightToLeft: 1,
    conflicts: 1,
    unchanged: 7,
    hasCopies: true,
  })
  assert.equal(summarizeSyncPlan({ actions: [], unchanged: 3 }).hasCopies, false)
  assert.equal(
    summarizeSyncPlan({
      actions: [{ action: 'conflict', path: 'x', reason: 'r' }],
      unchanged: 0,
    }).hasCopies,
    false,
  )
})

test('desktop: progress percent clamps and handles unknown total / done', () => {
  const base: LargeProgress = {
    job_id: 'j1', phase: 'reading_left', bytes_read: 50, total_bytes: 200, lines: 10,
  }
  assert.equal(progressPercent(base), 25)
  assert.equal(progressPercent({ ...base, bytes_read: 999 }), 100)
  assert.equal(progressPercent({ ...base, total_bytes: 0 }), null)
  assert.equal(progressPercent({ ...base, phase: 'done', bytes_read: 0 }), 100)
})

test('desktop: formatBytes and pathBasename', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(1024), '1.0 KB')
  assert.equal(formatBytes(1536), '1.5 KB')
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB')
  assert.equal(formatBytes(-1), '—')
  assert.equal(pathBasename('/home/user/docs/report.txt'), 'report.txt')
  assert.equal(pathBasename('C:\\Users\\Walter\\report.txt'), 'report.txt')
  assert.equal(pathBasename('/home/user/docs/'), 'docs')
  assert.equal(pathBasename('report.txt'), 'report.txt')
})
