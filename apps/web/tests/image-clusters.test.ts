import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeChangeRegions } from '../app/utils/image-clusters.ts'

test('nearby clusters merge, far clusters stay separate', () => {
  const regions = mergeChangeRegions([
    { x: 0, y: 0, width: 10, height: 10, pixels: 5 },
    { x: 20, y: 4, width: 10, height: 10, pixels: 7 },
    { x: 500, y: 400, width: 30, height: 20, pixels: 9 },
  ], 24)
  assert.equal(regions.length, 2)
  assert.deepEqual(regions[0], { x: 0, y: 0, width: 30, height: 14, pixels: 12 })
  assert.equal(regions[1]!.pixels, 9)
})

test('empty input stays empty', () => {
  assert.deepEqual(mergeChangeRegions([]), [])
})
