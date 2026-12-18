// Mouse-wheel zoom for the image compare viewer. The viewer transform is
// `translate(pan) scale(zoom) rotate(...)` with origin at the container
// centre, so a content point's screen offset from the centre is
// `pan + zoom * R * point`. Scaling zoom by k moves that offset to
// `pan + k * (offset - pan)`; adjusting pan by the inverse keeps the
// point under the cursor fixed, whatever the rotation.

export const IMAGE_ZOOM_MIN = 0.25
export const IMAGE_ZOOM_MAX = 4

export interface ZoomState {
  zoom: number
  pan: { x: number, y: number }
}

/** Zoom factor for a wheel event; deltaMode 1 = lines, 2 = pages. */
export function wheelZoomFactor(deltaY: number, deltaMode: number): number {
  const pixels = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 400 : deltaY
  return Math.exp(-pixels * 0.0015)
}

/**
 * Apply a wheel zoom around the cursor. `cursor` is the cursor offset
 * from the container centre in CSS pixels.
 */
export function zoomAroundCursor(state: ZoomState, cursor: { x: number, y: number }, factor: number): ZoomState {
  const zoom = Math.min(IMAGE_ZOOM_MAX, Math.max(IMAGE_ZOOM_MIN, state.zoom * factor))
  const k = zoom / state.zoom
  return {
    zoom,
    pan: {
      x: state.pan.x + (cursor.x - state.pan.x) * (1 - k),
      y: state.pan.y + (cursor.y - state.pan.y) * (1 - k),
    },
  }
}
