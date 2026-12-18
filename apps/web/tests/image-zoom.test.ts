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

import { containRect, focusRegionView, regionBoxInColumn } from '../app/utils/image-zoom.ts'

// Walter 18/12 case: 1280x720 thumbnails, red-stroke region x714 y42 36x18.
const region = { x: 714, y: 42, width: 36, height: 18 }

test('region box accounts for object-contain letterbox', () => {
  // Split column 610x650: image scales to 610x343.125, letterboxed vertically.
  const rect = containRect(610, 650, 1280, 720)
  assert.equal(rect.width, 610)
  assert.ok(Math.abs(rect.top - (650 - 343.125) / 2) < 1e-9)
  const box = regionBoxInColumn(610, 650, 1280, 720, region)
  assert.ok(Math.abs(box.left - 714 * (610 / 1280)) < 1e-9)
  assert.ok(Math.abs(box.top - (rect.top + 42 * (610 / 1280))) < 1e-9)
  assert.ok(Math.abs(box.width - 36 * (610 / 1280)) < 1e-9)
})

function screenCenter(view: { zoom: number, pan: { x: number, y: number } }, frame: { width: number, height: number }, center: { x: number, y: number }, rotateDeg = 0) {
  const rad = (rotateDeg * Math.PI) / 180
  const p = { x: center.x - frame.width / 2, y: center.y - frame.height / 2 }
  return {
    x: frame.width / 2 + view.pan.x + view.zoom * (p.x * Math.cos(rad) - p.y * Math.sin(rad)),
    y: frame.height / 2 + view.pan.y + view.zoom * (p.x * Math.sin(rad) + p.y * Math.cos(rad)),
  }
}

test('focus centres the region midpoint in split view, both copies visible', () => {
  const frame = { width: 1220, height: 650 }
  const colW = frame.width / 2
  const box = regionBoxInColumn(colW, frame.height, 1280, 720, region)
  const centers = [
    { x: box.left + box.width / 2, y: box.top + box.height / 2 },
    { x: colW + box.left + box.width / 2, y: box.top + box.height / 2 },
  ]
  const view = focusRegionView({ frameWidth: frame.width, frameHeight: frame.height, centers, regionBox: box, columnWidth: colW, rotateDeg: 0 })
  const left = screenCenter(view, frame, centers[0]!)
  const right = screenCenter(view, frame, centers[1]!)
  // Midpoint lands on the frame centre; both region copies inside the frame.
  assert.ok(Math.abs((left.x + right.x) / 2 - frame.width / 2) < 1e-6)
  assert.ok(Math.abs(left.y - frame.height / 2) < 1e-6)
  const half = (box.width * view.zoom) / 2
  assert.ok(left.x - half > 0 && right.x + half < frame.width)
  assert.ok(view.zoom > 1 && view.zoom < 2)
})

test('focus centres the region in single-image modes and when rotated', () => {
  const frame = { width: 1220, height: 650 }
  const box = regionBoxInColumn(frame.width, frame.height, 1280, 720, region)
  const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  for (const rotateDeg of [0, 90, 180, 270]) {
    const view = focusRegionView({ frameWidth: frame.width, frameHeight: frame.height, centers: [center], regionBox: box, columnWidth: frame.width, rotateDeg })
    const at = screenCenter(view, frame, center, rotateDeg)
    assert.ok(Math.abs(at.x - frame.width / 2) < 1e-6, `rotate ${rotateDeg} x`)
    assert.ok(Math.abs(at.y - frame.height / 2) < 1e-6, `rotate ${rotateDeg} y`)
  }
})

test('region centre lands on frame centre (<2px) across frame sizes', () => {
  // Walter 18/12 follow-up: focus must put the region centre exactly on
  // the frame centre, vertically included (letterbox accounted for).
  for (const frame of [
    { width: 1220, height: 650 },
    { width: 1425, height: 887 },
    { width: 900, height: 700 },
    { width: 1600, height: 900 },
    { width: 760, height: 540 },
  ]) {
    const box = regionBoxInColumn(frame.width, frame.height, 1280, 720, region)
    const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    const view = focusRegionView({ frameWidth: frame.width, frameHeight: frame.height, centers: [center], regionBox: box, columnWidth: frame.width, rotateDeg: 0 })
    const at = screenCenter(view, frame, center)
    assert.ok(Math.abs(at.x - frame.width / 2) < 2, `${frame.width}x${frame.height} x off by ${at.x - frame.width / 2}`)
    assert.ok(Math.abs(at.y - frame.height / 2) < 2, `${frame.width}x${frame.height} y off by ${at.y - frame.height / 2}`)
    // Zoom is no longer capped by keeping two split copies in frame:
    // the small region is shown large.
    assert.ok(view.zoom >= 2, `${frame.width}x${frame.height} zoom ${view.zoom}`)
  }
})

test('split midpoint is centred and copies equidistant from frame centre', () => {
  for (const frame of [{ width: 1425, height: 887 }, { width: 1000, height: 600 }]) {
    const colW = frame.width / 2
    const box = regionBoxInColumn(colW, frame.height, 1280, 720, region)
    const centers = [
      { x: box.left + box.width / 2, y: box.top + box.height / 2 },
      { x: colW + box.left + box.width / 2, y: box.top + box.height / 2 },
    ]
    const view = focusRegionView({ frameWidth: frame.width, frameHeight: frame.height, centers, regionBox: box, columnWidth: colW, rotateDeg: 0 })
    const left = screenCenter(view, frame, centers[0]!)
    const right = screenCenter(view, frame, centers[1]!)
    assert.ok(Math.abs((left.x + right.x) / 2 - frame.width / 2) < 2)
    assert.ok(Math.abs(left.y - frame.height / 2) < 2)
    assert.ok(Math.abs(right.y - frame.height / 2) < 2)
    assert.ok(Math.abs((frame.width / 2 - left.x) - (right.x - frame.width / 2)) < 2)
  }
})
