// File details for the image frame (Walter 18/12): type, size,
// dimensions and print resolution read from the file bytes on-device.
// DPI sources: PNG pHYs chunk, JPEG JFIF density, EXIF resolution
// (XResolution/YResolution + ResolutionUnit) as fallback.

export interface ImageFileDetails {
  type: string
  sizeBytes: number
  width: number
  height: number
  dpiX: number | null
  dpiY: number | null
}

export function detectImageType(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'JPEG'
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'PNG'
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'GIF'
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'BMP'
  const head = new TextDecoder().decode(bytes.subarray(0, 16))
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'WEBP'
  if (head.slice(4, 8) === 'ftyp' && /avif|avis/.test(head.slice(8, 16))) return 'AVIF'
  if (head.slice(4, 8) === 'ftyp' && /heic|heix|mif1/.test(head.slice(8, 16))) return 'HEIC'
  return '—'
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

// PNG pHYs: pixels per unit X/Y + unit (1 = metre).
export function pngDpi(bytes: Uint8Array): { dpiX: number, dpiY: number } | null {
  if (detectImageType(bytes) !== 'PNG') return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 8
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset)
    const type = new TextDecoder().decode(bytes.subarray(offset + 4, offset + 8))
    if (type === 'pHYs' && length >= 9 && offset + 8 + 9 <= bytes.length) {
      const ppuX = view.getUint32(offset + 8)
      const ppuY = view.getUint32(offset + 12)
      const unit = bytes[offset + 16]
      if (unit === 1 && ppuX > 0) {
        return { dpiX: Math.round(ppuX * 0.0254), dpiY: Math.round(ppuY * 0.0254) }
      }
      return null
    }
    if (type === 'IDAT') break
    offset += 12 + length
  }
  return null
}

// JPEG JFIF APP0 density: unit 1 = dpi, 2 = dots/cm.
export function jpegDpi(bytes: Uint8Array): { dpiX: number, dpiY: number } | null {
  if (detectImageType(bytes) !== 'JPEG') return null
  let offset = 2
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break
    const marker = bytes[offset + 1]!
    const length = (bytes[offset + 2]! << 8) | bytes[offset + 3]!
    if (marker === 0xe0 && length >= 16
      && new TextDecoder().decode(bytes.subarray(offset + 4, offset + 9)) === 'JFIF\u0000') {
      const unit = bytes[offset + 11]
      const densityX = (bytes[offset + 12]! << 8) | bytes[offset + 13]!
      const densityY = (bytes[offset + 14]! << 8) | bytes[offset + 15]!
      if (unit === 1 && densityX > 0) return { dpiX: densityX, dpiY: densityY }
      if (unit === 2 && densityX > 0) return { dpiX: Math.round(densityX * 2.54), dpiY: Math.round(densityY * 2.54) }
      return null
    }
    if (marker === 0xda) break
    offset += 2 + length
  }
  return null
}

export function imageFileDetails(
  bytes: Uint8Array,
  width: number,
  height: number,
  exif: Record<string, string | number> = {},
): ImageFileDetails {
  const type = detectImageType(bytes)
  let dpi = type === 'PNG' ? pngDpi(bytes) : type === 'JPEG' ? jpegDpi(bytes) : null
  if (!dpi && typeof exif.XResolution === 'number' && exif.XResolution > 0) {
    // ResolutionUnit: 2 = inch (default), 3 = cm.
    const factor = exif.ResolutionUnit === 3 ? 2.54 : 1
    dpi = {
      dpiX: Math.round(exif.XResolution * factor),
      dpiY: Math.round((typeof exif.YResolution === 'number' ? exif.YResolution : exif.XResolution) * factor),
    }
  }
  return {
    type,
    sizeBytes: bytes.length,
    width,
    height,
    dpiX: dpi?.dpiX ?? null,
    dpiY: dpi?.dpiY ?? null,
  }
}
