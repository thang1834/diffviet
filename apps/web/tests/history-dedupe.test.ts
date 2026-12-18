import assert from 'node:assert/strict'
import { test } from 'node:test'
import { historyContentHash, isDuplicateOfLatest } from '../app/utils/idb.ts'

test('history: identical content to latest is a duplicate', () => {
  const entries = [{ left: 'a', right: 'b' }, { left: 'x', right: 'y' }]
  assert.equal(isDuplicateOfLatest(entries, { left: 'a', right: 'b' }), true)
  assert.equal(isDuplicateOfLatest(entries, { left: 'a', right: 'c' }), false)
  assert.equal(isDuplicateOfLatest([], { left: 'a', right: 'b' }), false)
})

test('history: content hash is stable and side-sensitive', () => {
  assert.equal(historyContentHash('a', 'b'), historyContentHash('a', 'b'))
  assert.notEqual(historyContentHash('a', 'b'), historyContentHash('b', 'a'))
})
