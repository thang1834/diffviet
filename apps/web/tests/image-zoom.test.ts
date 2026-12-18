import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wheelZoomFactor, zoomAroundCursor } from '../app/utils/image-zoom.ts'

test('wheel up zooms in, wheel down zooms out, line mode scales up', () => {
  assert.ok(wheelZoomFactor(-100, 0) > 1)
  assert.ok(wheelZoomFactor(100, 0) < 1)
  assert.ok(wheelZoomFactor(-3, 1) > wheelZoomFactor(-3, 0))
})

test('point under cursor stays fixed while zooming', () => {
  const state = { zoom: 1, pan: { x: 20, y: -10 } }
  const cursor = { x: 150, y: 80 }
  const next = zoomAroundCursor(state, cursor, 2)
  assert.equal(next.zoom, 2)
  // Screen offset of the content point under the cursor must not move:
  // offset' = pan' + k * (cursor - pan) === cursor.
  assert.equal(next.pan.x + 2 * (cursor.x - state.pan.x), cursor.x)
  assert.equal(next.pan.y + 2 * (cursor.y - state.pan.y), cursor.y)
})

test('zoom clamps to the viewer range', () => {
  assert.equal(zoomAroundCursor({ zoom: 4, pan: { x: 0, y: 0 } }, { x: 0, y: 0 }, 2).zoom, 4)
  assert.equal(zoomAroundCursor({ zoom: 0.25, pan: { x: 0, y: 0 } }, { x: 0, y: 0 }, 0.5).zoom, 0.25)
})
