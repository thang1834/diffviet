import assert from 'node:assert/strict'
import test from 'node:test'
import { detectImageType, formatFileSize, imageFileDetails, jpegDpi, pngDpi } from '../app/utils/image-details.ts'
import { diffOcrText, markChangedBlocks } from '../app/utils/image-ocr.ts'

function pngWithPhys(ppu: number): Uint8Array {
  const bytes = new Uint8Array(8 + 4 + 4 + 9 + 4)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const view = new DataView(bytes.buffer)
  view.setUint32(8, 9)
  bytes.set(new TextEncoder().encode('pHYs'), 12)
  view.setUint32(16, ppu)
  view.setUint32(20, ppu)
  bytes[24] = 1
  return bytes
}

function jpegWithJfif(unit: number, density: number): Uint8Array {
  const bytes = new Uint8Array(2 + 2 + 16)
  bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
  bytes.set(new TextEncoder().encode('JFIF\u0000'), 6)
  bytes[13] = unit
  bytes[14] = density >> 8; bytes[15] = density & 0xff
  bytes[16] = density >> 8; bytes[17] = density & 0xff
  return bytes
}

test('file details: type, size, dpi from PNG pHYs and JPEG JFIF', () => {
  assert.equal(detectImageType(pngWithPhys(5669)), 'PNG')
  assert.deepEqual(pngDpi(pngWithPhys(5669)), { dpiX: 144, dpiY: 144 })
  assert.deepEqual(jpegDpi(jpegWithJfif(1, 144)), { dpiX: 144, dpiY: 144 })
  assert.deepEqual(jpegDpi(jpegWithJfif(2, 57)), { dpiX: 145, dpiY: 145 })
  const details = imageFileDetails(pngWithPhys(2835), 2600, 2734)
  assert.equal(details.dpiX, 72)
  assert.equal(details.width, 2600)
  assert.equal(formatFileSize(162260), '158.46 KB')
  // EXIF fallback when the container carries no density.
  const exifOnly = imageFileDetails(new Uint8Array([0x47, 0x49, 0x46, 0x38]), 10, 10, { XResolution: 300, YResolution: 300, ResolutionUnit: 2 })
  assert.equal(exifOnly.dpiX, 300)
})

test('ocr block diff flags only blocks without a text twin', () => {
  const block = (text: string, x = 0) => ({ text, x, y: 0, width: 10, height: 10 })
  const marked = markChangedBlocks(
    [block('Xin chào'), block('Giá 100k'), block('Giá 100k', 50)],
    [block('Xin chào'), block('Giá 120k')],
  )
  assert.deepEqual(marked.left, [false, true, true])
  assert.deepEqual(marked.right, [false, true])
})

test('ocr text diff marks removed and added words', () => {
  const diff = diffOcrText('Hạn dùng 12 tháng', 'Hạn dùng 24 tháng')
  assert.deepEqual(diff.left.filter(t => t.type === 'removed').map(t => t.text), ['12'])
  assert.deepEqual(diff.right.filter(t => t.type === 'added').map(t => t.text), ['24'])
})
