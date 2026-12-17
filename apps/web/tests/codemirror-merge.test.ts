// #19 CodeMirror MergeView logic: chunk accept/reject math is exercised
// against real @codemirror/merge Chunk ranges (the same objects the
// editor hands the toolbar), plus the external-sync guard that keeps
// parent <-> editor updates from looping. The DOM editor itself is
// covered by the Chromium e2e script (scripts/e2e-web.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Chunk } from '@codemirror/merge'
import { Text } from '@codemirror/state'
import {
  applyRevertChange,
  chunkIndexAtPosition,
  chunkRevertChange,
  needsExternalSync,
  pickChunkIndex,
} from '../app/utils/merge-editor-logic.ts'

function chunksOf(left: string, right: string) {
  return Chunk.build(Text.of(left.split('\n')), Text.of(right.split('\n')))
}

test('#19 external sync: only real external changes are pushed in', () => {
  assert.equal(needsExternalSync('abc', 'abc'), false) // echo of own edit
  assert.equal(needsExternalSync('abc', 'abd'), true) // sample/swap/file
  assert.equal(needsExternalSync('', 'x'), true)
})

test('#19 accept chunk (right-to-left) makes both sides equal there', () => {
  const left = 'một\nhai\nba\nbốn'
  const right = 'một\nHAI\nba\nBỐN'
  const chunks = chunksOf(left, right)
  assert.equal(chunks.length, 2)
  const change = chunkRevertChange(left, right, chunks[0]!, 'right-to-left')
  assert.equal(change.side, 'left')
  assert.equal(applyRevertChange(left, change), 'một\nHAI\nba\nbốn')
})

test('#19 reject chunk (left-to-right) restores the original text', () => {
  const left = 'một\nhai\nba\nbốn'
  const right = 'một\nHAI\nba\nBỐN'
  const chunks = chunksOf(left, right)
  const change = chunkRevertChange(left, right, chunks[1]!, 'left-to-right')
  assert.equal(change.side, 'right')
  assert.equal(applyRevertChange(right, change), 'một\nHAI\nba\nbốn')
})

test('#19 accept/reject handle pure insertion and deletion chunks', () => {
  const left = 'a\nc'
  const right = 'a\nb\nc'
  const chunks = chunksOf(left, right)
  assert.equal(chunks.length, 1)
  // Accept the inserted line into the left doc.
  const accept = chunkRevertChange(left, right, chunks[0]!, 'right-to-left')
  assert.equal(applyRevertChange(left, accept), right)
  // Reject it from the right doc.
  const reject = chunkRevertChange(left, right, chunks[0]!, 'left-to-right')
  assert.equal(applyRevertChange(right, reject), left)
})

test('#19 chunk at end of document uses doc-safe end positions', () => {
  const left = 'a\nb'
  const right = 'a\nb\nc'
  const chunks = chunksOf(left, right)
  assert.equal(chunks.length, 1)
  const accept = chunkRevertChange(left, right, chunks[0]!, 'right-to-left')
  assert.ok(accept.to <= left.length)
  assert.equal(applyRevertChange(left, accept), right)
})

test('#19 cursor picks its chunk, otherwise the first chunk', () => {
  const left = 'một\nhai\nba\nbốn'
  const right = 'một\nHAI\nba\nBỐN'
  const chunks = chunksOf(left, right)
  const second = chunks[1]!
  assert.equal(chunkIndexAtPosition(chunks, 'right', second.fromB + 1), 1)
  assert.equal(pickChunkIndex(chunks, 'right', second.fromB + 1), 1)
  // Cursor on an unchanged line falls back to the first chunk.
  assert.equal(pickChunkIndex(chunks, 'left', 1), 0)
  assert.equal(pickChunkIndex([], 'left', 0), -1)
})
