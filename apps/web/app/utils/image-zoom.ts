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

export interface RegionRect {
  x: number
  y: number
  width: number
  height: number
}

/** Rectangle an `object-contain` image actually occupies inside its box. */
export function containRect(boxWidth: number, boxHeight: number, imageWidth: number, imageHeight: number) {
  const scale = Math.min(boxWidth / imageWidth, boxHeight / imageHeight)
  const width = imageWidth * scale
  const height = imageHeight * scale
  return { left: (boxWidth - width) / 2, top: (boxHeight - height) / 2, width, height, scale }
}

/**
 * Region box in CSS pixels inside one viewer column, accounting for the
 * object-contain letterbox. `offset` is where this side's image sits in
 * the diff canvas (centre alignment of different-sized images).
 */
export function regionBoxInColumn(
  boxWidth: number,
  boxHeight: number,
  imageWidth: number,
  imageHeight: number,
  region: RegionRect,
  offset: { x: number, y: number } = { x: 0, y: 0 },
) {
  const rect = containRect(boxWidth, boxHeight, imageWidth, imageHeight)
  return {
    left: rect.left + (region.x - offset.x) * rect.scale,
    top: rect.top + (region.y - offset.y) * rect.scale,
    width: region.width * rect.scale,
    height: region.height * rect.scale,
  }
}

/**
 * View (zoom + pan) that centres a change region in the frame.
 * `centers` are the region centres in untransformed frame coordinates —
 * one entry for single-image modes, two for the split view, where the
 * midpoint is centred and zoom is capped so both copies stay visible.
 * Screen offset of a content point p (from frame centre) is
 * `pan + zoom * R(rotate) * p`, so pan = -zoom * R * p centres it.
 */
export function focusRegionView(input: {
  frameWidth: number
  frameHeight: number
  centers: { x: number, y: number }[]
  regionBox: { width: number, height: number }
  columnWidth: number
  rotateDeg: number
}): ZoomState {
  const { frameWidth, frameHeight, centers, regionBox, rotateDeg } = input
  const mid = {
    x: centers.reduce((sum, c) => sum + c.x, 0) / centers.length,
    y: centers.reduce((sum, c) => sum + c.y, 0) / centers.length,
  }
  const rad = (rotateDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  // Bounding box of all region copies (split: both dashed boxes), rotated,
  // so the chosen zoom keeps every copy inside the frame.
  const spreadX = Math.max(...centers.map(c => c.x)) - Math.min(...centers.map(c => c.x))
  const spreadY = Math.max(...centers.map(c => c.y)) - Math.min(...centers.map(c => c.y))
  const boxW = spreadX + Math.max(regionBox.width, 1)
  const boxH = spreadY + Math.max(regionBox.height, 1)
  const rotatedW = Math.abs(cos) * boxW + Math.abs(sin) * boxH
  const rotatedH = Math.abs(sin) * boxW + Math.abs(cos) * boxH
  const fitWidth = centers.length > 1
    ? (frameWidth * 0.92) / rotatedW
    : (frameWidth * 0.5) / rotatedW
  const fitHeight = (frameHeight * (centers.length > 1 ? 0.92 : 0.55)) / rotatedH
  const zoom = Math.min(IMAGE_ZOOM_MAX, Math.max(IMAGE_ZOOM_MIN, Math.min(fitWidth, fitHeight)))
  const p = { x: mid.x - frameWidth / 2, y: mid.y - frameHeight / 2 }
  return {
    zoom,
    pan: {
      x: -zoom * (p.x * cos - p.y * sin),
      y: -zoom * (p.x * sin + p.y * cos),
    },
  }
}
