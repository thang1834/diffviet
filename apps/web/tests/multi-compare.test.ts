// Multi-version comparison pairs: every version diffs against version 1.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clampVersionCount, comparisonPairs, extraVersionIndexes } from '../app/utils/multi-compare.ts'

test('multi-compare: 2 versions keep the classic single pair', () => {
  assert.deepEqual(comparisonPairs(2), [{ base: 0, other: 1 }])
  assert.deepEqual(extraVersionIndexes(2), [])
})

test('multi-compare: N versions diff each against the original', () => {
  assert.deepEqual(comparisonPairs(5), [
    { base: 0, other: 1 },
    { base: 0, other: 2 },
    { base: 0, other: 3 },
    { base: 0, other: 4 },
  ])
  assert.deepEqual(extraVersionIndexes(4), [2, 3])
  assert.deepEqual(comparisonPairs(1), [])
})

test('multi-compare: version count clamps into the configured range', () => {
  assert.equal(clampVersionCount(3, 2, 5), 3)
  assert.equal(clampVersionCount(1, 2, 5), 2)
  assert.equal(clampVersionCount(9, 2, 4), 4)
  assert.equal(clampVersionCount(3.7, 2, 5), 3)
  assert.equal(clampVersionCount(undefined, 2, 5), 2)
  assert.equal(clampVersionCount('4', 2, 5), 2)
})
