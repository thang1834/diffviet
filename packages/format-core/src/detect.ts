// Format detection by magic bytes first, extension second.
import { isZip, readZip } from './zip.ts'

export type FormatKind =
  | 'text' | 'json' | 'yaml' | 'xml' | 'csv' | 'spreadsheet'
  | 'pdf' | 'docx' | 'pptx' | 'image' | 'archive' | 'binary'

export interface DetectedFormat {
  kind: FormatKind
  extension: string
  label: string
}

const EXT_KIND: Record<string, FormatKind> = {
  json: 'json', jsonc: 'json', yaml: 'yaml', yml: 'yaml', xml: 'xml', svg: 'xml',
  csv: 'csv', tsv: 'csv', xlsx: 'spreadsheet', xlsm: 'spreadsheet', xls: 'spreadsheet', ods: 'spreadsheet',
  pdf: 'pdf', docx: 'docx', pptx: 'pptx',
  png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', bmp: 'image',
  zip: 'archive',
}

export function extensionOf(name: string): string {
  const at = name.lastIndexOf('.')
  return at < 0 ? '' : name.slice(at + 1).toLowerCase()
}

export function detectFormat(name: string, bytes?: Uint8Array): DetectedFormat {
  const extension = extensionOf(name)
  const byExtension = EXT_KIND[extension]
  if (bytes && bytes.length >= 4) {
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return { kind: 'pdf', extension, label: 'PDF' }
    }
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return { kind: 'image', extension, label: 'PNG' }
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return { kind: 'image', extension, label: 'JPEG' }
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return { kind: 'image', extension, label: 'GIF' }
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) return { kind: 'image', extension, label: 'BMP' }
    if (bytes.length >= 12 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
      return { kind: 'image', extension, label: 'WebP' }
    }
    // OLE2 compound file: legacy XLS (DOC/PPT are out of scope).
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
      return { kind: extension === 'xls' ? 'spreadsheet' : 'binary', extension, label: 'OLE2 (XLS cũ)' }
    }
    if (isZip(bytes)) {
      try {
        const paths = readZip(bytes, { maxEntries: 10_000 }).map(entry => entry.path)
        if (paths.includes('word/document.xml')) return { kind: 'docx', extension, label: 'DOCX' }
        if (paths.some(p => /^ppt\/slides\/slide\d+\.xml$/.test(p))) return { kind: 'pptx', extension, label: 'PPTX' }
        if (paths.includes('xl/workbook.xml')) return { kind: 'spreadsheet', extension, label: 'XLSX' }
        if (paths.includes('content.xml') && paths.includes('META-INF/manifest.xml')) {
          return { kind: 'spreadsheet', extension, label: 'ODS' }
        }
      } catch { /* fall through to extension */ }
      return { kind: byExtension ?? 'archive', extension, label: 'ZIP' }
    }
    if (bytes.subarray(0, 4096).includes(0)) {
      const sample = bytes.subarray(0, 4096)
      const nulParity = sample.filter((b, i) => b === 0 && i % 2 === 1).length
      if (nulParity < sample.length / 8) return { kind: 'binary', extension, label: 'Nhị phân' }
    }
  }
  return { kind: byExtension ?? 'text', extension, label: extension ? extension.toUpperCase() : 'Text' }
}
