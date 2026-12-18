// Pixel image diff with anti-aliasing tolerance, change clusters and
// basic EXIF comparison (features #35, #36). Own implementation in the
// spirit of pixelmatch (ISC) — no code copied.
export interface RgbaImage { width: number, height: number, data: Uint8ClampedArray }

export interface ImageDiffResult {
  width: number
  height: number
  diffPixels: number
  totalPixels: number
  percentDifferent: number
  /** RGBA overlay: red = different, yellow = anti-aliased, faint gray = same. */
  overlay: Uint8ClampedArray
  clusters: { x: number, y: number, width: number, height: number, pixels: number }[]
}

function colorDistance(a: Uint8ClampedArray, ai: number, b: Uint8ClampedArray, bi: number): number {
  // Perceptual-ish weighted distance with alpha blending on white.
  const blend = (data: Uint8ClampedArray, i: number) => {
    const alpha = data[i + 3]! / 255
    return [
      data[i]! * alpha + 255 * (1 - alpha),
      data[i + 1]! * alpha + 255 * (1 - alpha),
      data[i + 2]! * alpha + 255 * (1 - alpha),
    ] as const
  }
  const [r1, g1, b1] = blend(a, ai)
  const [r2, g2, b2] = blend(b, bi)
  const dr = r1 - r2
  const dg = g1 - g2
  const db = b1 - b2
  return 0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db
}

function isAntiAliased(image: RgbaImage, x: number, y: number): boolean {
  // A pixel is anti-aliased when a neighbour is both much brighter and
  // another much darker than it (edge of a rendered shape/text).
  const center = (y * image.width + x) * 4
  const brightness = (i: number) => 0.299 * image.data[i]! + 0.587 * image.data[i + 1]! + 0.114 * image.data[i + 2]!
  const value = brightness(center)
  let brighter = false
  let darker = false
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= image.width || ny >= image.height) continue
      const neighbour = brightness((ny * image.width + nx) * 4)
      if (neighbour > value + 32) brighter = true
      if (neighbour < value - 32) darker = true
    }
  }
  return brighter && darker
}

export function padImage(image: RgbaImage, width: number, height: number): RgbaImage {
  if (image.width === width && image.height === height) return image
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < Math.min(height, image.height); y++) {
    data.set(
      image.data.subarray(y * image.width * 4, (y * image.width + Math.min(width, image.width)) * 4),
      y * width * 4,
    )
  }
  return { width, height, data }
}

export function diffImages(
  left: RgbaImage,
  right: RgbaImage,
  options: { threshold?: number, includeAntiAliased?: boolean } = {},
): ImageDiffResult {
  const width = Math.max(left.width, right.width)
  const height = Math.max(left.height, right.height)
  const a = padImage(left, width, height)
  const b = padImage(right, width, height)
  const threshold = options.threshold ?? 0.1
  const maxDistance = 255 * 255 * threshold * threshold
  const overlay = new Uint8ClampedArray(width * height * 4)
  const mask = new Uint8Array(width * height)
  let diffPixels = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const distance = colorDistance(a.data, i, b.data, i)
      if (distance <= maxDistance) {
        const gray = Math.round(0.299 * a.data[i]! + 0.587 * a.data[i + 1]! + 0.114 * a.data[i + 2]!)
        const faded = Math.round(gray * 0.25 + 255 * 0.75)
        overlay.set([faded, faded, faded, 255], i)
        continue
      }
      const aa = isAntiAliased(a, x, y) || isAntiAliased(b, x, y)
      if (aa && !options.includeAntiAliased) {
        overlay.set([255, 200, 0, 255], i)
        continue
      }
      overlay.set([255, 0, 64, 255], i)
      mask[y * width + x] = 1
      diffPixels++
    }
  }
  // Connected-component clusters on a coarse grid to keep it fast.
  const cell = Math.max(1, Math.floor(Math.max(width, height) / 200))
  const gridW = Math.ceil(width / cell)
  const gridH = Math.ceil(height / cell)
  const grid = new Uint32Array(gridW * gridH)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]) grid[Math.floor(y / cell) * gridW + Math.floor(x / cell)]!++
    }
  }
  const visited = new Uint8Array(gridW * gridH)
  const clusters: ImageDiffResult['clusters'] = []
  for (let gy = 0; gy < gridH; gy++) {
    for (let gx = 0; gx < gridW; gx++) {
      const start = gy * gridW + gx
      if (!grid[start] || visited[start]) continue
      let minX = gx, maxX = gx, minY = gy, maxY = gy, pixels = 0
      const queue = [start]
      visited[start] = 1
      while (queue.length) {
        const current = queue.pop()!
        const cx = current % gridW
        const cy = Math.floor(current / gridW)
        pixels += grid[current]!
        minX = Math.min(minX, cx); maxX = Math.max(maxX, cx)
        minY = Math.min(minY, cy); maxY = Math.max(maxY, cy)
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = cx + dx
          const ny = cy + dy
          if (nx < 0 || ny < 0 || nx >= gridW || ny >= gridH) continue
          const next = ny * gridW + nx
          if (grid[next] && !visited[next]) { visited[next] = 1; queue.push(next) }
        }
      }
      clusters.push({
        x: minX * cell,
        y: minY * cell,
        width: Math.min(width, (maxX + 1) * cell) - minX * cell,
        height: Math.min(height, (maxY + 1) * cell) - minY * cell,
        pixels,
      })
    }
  }
  clusters.sort((p, q) => q.pixels - p.pixels)
  const totalPixels = width * height
  return {
    width,
    height,
    diffPixels,
    totalPixels,
    percentDifferent: totalPixels ? (diffPixels / totalPixels) * 100 : 0,
    overlay,
    clusters: clusters.slice(0, 50),
  }
}

// --- EXIF (JPEG APP1) -------------------------------------------------------
export interface ExifInfo { [key: string]: string | number }

const EXIF_TAGS: Record<number, string> = {
  0x010f: 'Make', 0x0110: 'Model', 0x0112: 'Orientation',
  0x011a: 'XResolution', 0x011b: 'YResolution', 0x0128: 'ResolutionUnit', 0x0132: 'DateTime',
  0x9003: 'DateTimeOriginal', 0x829a: 'ExposureTime', 0x829d: 'FNumber',
  0x8827: 'ISO', 0x920a: 'FocalLength', 0xa002: 'PixelXDimension', 0xa003: 'PixelYDimension',
}

export function parseExif(bytes: Uint8Array): ExifInfo {
  const out: ExifInfo = {}
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return out
  let offset = 2
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break
    const marker = bytes[offset + 1]!
    const length = (bytes[offset + 2]! << 8) | bytes[offset + 3]!
    if (marker === 0xe1 && length > 8
      && new TextDecoder().decode(bytes.subarray(offset + 4, offset + 10)) === 'Exif\u0000\u0000') {
      const tiff = offset + 10
      const little = bytes[tiff] === 0x49
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      const u16 = (at: number) => view.getUint16(at, little)
      const u32 = (at: number) => view.getUint32(at, little)
      const readIfd = (ifdOffset: number, depth: number) => {
        if (depth > 3 || tiff + ifdOffset + 2 > bytes.length) return
        const count = u16(tiff + ifdOffset)
        for (let i = 0; i < count; i++) {
          const at = tiff + ifdOffset + 2 + i * 12
          if (at + 12 > bytes.length) return
          const tag = u16(at)
          const type = u16(at + 2)
          const valueCount = u32(at + 4)
          const typeSize = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8][type] ?? 1
          const totalSize = typeSize * valueCount
          const valueAt = totalSize <= 4 ? at + 8 : tiff + u32(at + 8)
          if (tag === 0x8769) { readIfd(u32(at + 8), depth + 1); continue }
          const name = EXIF_TAGS[tag]
          if (!name || valueAt + totalSize > bytes.length) continue
          if (type === 2) {
            out[name] = new TextDecoder().decode(bytes.subarray(valueAt, valueAt + totalSize)).replace(/\u0000+$/, '').trim()
          } else if (type === 3) out[name] = u16(valueAt)
          else if (type === 4) out[name] = u32(valueAt)
          else if (type === 5 && valueCount >= 1) {
            const numerator = u32(valueAt)
            const denominator = u32(valueAt + 4)
            out[name] = denominator ? Math.round((numerator / denominator) * 1000) / 1000 : 0
          }
        }
      }
      readIfd(u32(tiff + 4), 0)
      return out
    }
    if (marker === 0xda) break
    offset += 2 + length
  }
  return out
}

export function diffExif(left: ExifInfo, right: ExifInfo): { key: string, left?: string | number, right?: string | number }[] {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  return [...keys].sort()
    .filter(key => String(left[key] ?? '') !== String(right[key] ?? ''))
    .map(key => ({ key, left: left[key], right: right[key] }))
}
