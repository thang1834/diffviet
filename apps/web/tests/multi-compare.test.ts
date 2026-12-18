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

import { alignMultiRows, mergedFromAligned } from '../app/utils/multi-compare.ts'

const row = (type: string, leftLine: number | null, rightLine: number | null, leftText: string | null, rightText: string | null) => ({
  type, leftLine, rightLine, leftText, rightText,
  leftSegments: leftText === null ? [] : [{ text: leftText, changed: type !== 'equal' }],
  rightSegments: rightText === null ? [] : [{ text: rightText, changed: type !== 'equal' }],
}) as never

test('multi-compare: 3 versions align into one table by base line', () => {
  // Contract example: 12 -> 24 months (v2), 12 -> 18 months (v3), plus an added line in v3.
  const pairV2 = [row('equal', 1, 1, 'Hợp đồng', 'Hợp đồng'), row('change', 2, 2, 'Thời hạn 12 tháng', 'Thời hạn 24 tháng')]
  const pairV3 = [row('equal', 1, 1, 'Hợp đồng', 'Hợp đồng'), row('change', 2, 2, 'Thời hạn 12 tháng', 'Thời hạn 18 tháng'), row('add', null, 3, null, 'Điều khoản mới')]
  const aligned = alignMultiRows([pairV2, pairV3])
  assert.equal(aligned.length, 3)
  assert.deepEqual(aligned[1]!.cells.map(c => c.text), ['Thời hạn 12 tháng', 'Thời hạn 24 tháng', 'Thời hạn 18 tháng'])
  assert.equal(aligned[1]!.changed, true)
  assert.deepEqual(aligned[2]!.cells.map(c => c.text), [null, null, 'Điều khoản mới'])
  // Default merge picks version 2; picking version 3 for the changed row wins.
  assert.equal(mergedFromAligned(aligned, {}), 'Hợp đồng\nThời hạn 24 tháng')
  assert.equal(mergedFromAligned(aligned, { 'base-2': 2, 'ins-2-0': 2 }), 'Hợp đồng\nThời hạn 18 tháng\nĐiều khoản mới')
  assert.equal(mergedFromAligned(aligned, { 'base-2': 0 }), 'Hợp đồng\nThời hạn 12 tháng')
})
