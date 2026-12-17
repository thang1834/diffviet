// DiffViet diff core — pure TypeScript, no DOM/Vue dependency.
// Line diff runs on normalized lines (ignore rules) via jsdiff Myers,
// while rows always carry the original text for display.
import { createTwoFilesPatch, diffArrays, diffChars, diffWordsWithSpace } from 'diff'

export type Granularity = 'line' | 'word' | 'char'

export interface DiffOptions {
  ignoreWhitespace?: 'none' | 'trim' | 'all'
  ignoreCase?: boolean
  ignoreBlankLines?: boolean
  ignoreVietnameseDiacritics?: boolean
  normalizeUnicode?: boolean
  customIgnorePatterns?: string[]
  granularity?: Granularity
  contextLines?: number
}

export interface DiffSegment { text: string, changed: boolean }

export interface DiffRow {
  type: 'equal' | 'add' | 'remove' | 'change'
  leftLine: number | null
  rightLine: number | null
  leftText: string | null
  rightText: string | null
  leftSegments: DiffSegment[]
  rightSegments: DiffSegment[]
  hunkId: number | null
}

export interface DiffHunk {
  id: number
  leftStart: number
  leftCount: number
  rightStart: number
  rightCount: number
  rowStart: number
  rowEnd: number
}

export interface DiffStats {
  added: number
  removed: number
  changed: number
  unchanged: number
  hunks: number
}

export interface DiffResult {
  rows: DiffRow[]
  hunks: DiffHunk[]
  stats: DiffStats
  warnings: string[]
}

const MAX_REFINE_LINE_LENGTH = 2000
const MAX_REFINE_PAIRS = 500
const MAX_CUSTOM_PATTERNS = 20
const MAX_PATTERN_LENGTH = 200
const MAX_SHARE_CHARS = 2_000_000

export function stripVietnameseDiacritics(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
}

export function validateCustomPatterns(patterns: string[]): {
  valid: boolean
  errors: { pattern: string, message: string }[]
} {
  const errors: { pattern: string, message: string }[] = []
  if (patterns.length > MAX_CUSTOM_PATTERNS) {
    errors.push({ pattern: '', message: `Tối đa ${MAX_CUSTOM_PATTERNS} mẫu bỏ qua.` })
  }
  for (const pattern of patterns) {
    if (pattern.length > MAX_PATTERN_LENGTH) {
      errors.push({ pattern, message: `Mẫu dài quá ${MAX_PATTERN_LENGTH} ký tự.` })
      continue
    }
    // Reject the classic catastrophic-backtracking shape: a quantified
    // group whose body itself contains a quantifier, e.g. (a+)+ or (.*)*.
    if (/\([^)]*[+*][^)]*\)\s*[+*]/.test(pattern) || /(\.\*){2,}/.test(pattern)) {
      errors.push({ pattern, message: 'Mẫu có cấu trúc lặp lồng nhau dễ gây treo (catastrophic backtracking).' })
      continue
    }
    try {
      new RegExp(pattern, 'g')
    } catch (error) {
      errors.push({ pattern, message: error instanceof Error ? error.message : 'Regex không hợp lệ.' })
    }
  }
  return { valid: errors.length === 0, errors }
}

export function normalizeForCompare(line: string, options: DiffOptions = {}): string {
  let value = line
  if (options.normalizeUnicode !== false) value = value.normalize('NFC')
  for (const pattern of options.customIgnorePatterns ?? []) {
    try {
      value = value.replace(new RegExp(pattern, 'g'), '\u0000')
    } catch {
      // Invalid patterns are reported by validateCustomPatterns; the
      // engine ignores them rather than failing the whole diff.
    }
  }
  if (options.ignoreVietnameseDiacritics) value = stripVietnameseDiacritics(value)
  if (options.ignoreCase) value = value.toLowerCase()
  if (options.ignoreWhitespace === 'all') value = value.replace(/\s+/g, '')
  else if (options.ignoreWhitespace === 'trim') value = value.trim()
  return value
}

function splitLines(text: string): string[] {
  if (text === '') return []
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = normalized.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

interface PreparedLine { text: string, lineNo: number, normalized: string }

function prepare(text: string, options: DiffOptions): PreparedLine[] {
  return splitLines(text)
    .map((line, index) => ({ text: line, lineNo: index + 1, normalized: normalizeForCompare(line, options) }))
    .filter(line => !options.ignoreBlankLines || line.normalized.trim() !== '')
}

function refineSegments(
  leftText: string,
  rightText: string,
  granularity: Granularity,
): { left: DiffSegment[], right: DiffSegment[] } {
  if (granularity === 'line') {
    return {
      left: [{ text: leftText, changed: true }],
      right: [{ text: rightText, changed: true }],
    }
  }
  // NFC first so combining marks never split from their base character.
  const leftNfc = leftText.normalize('NFC')
  const rightNfc = rightText.normalize('NFC')
  const changes = granularity === 'word'
    ? diffWordsWithSpace(leftNfc, rightNfc)
    : diffChars(leftNfc, rightNfc)
  const left: DiffSegment[] = []
  const right: DiffSegment[] = []
  for (const change of changes) {
    if (change.added) right.push({ text: change.value, changed: true })
    else if (change.removed) left.push({ text: change.value, changed: true })
    else {
      left.push({ text: change.value, changed: false })
      right.push({ text: change.value, changed: false })
    }
  }
  return { left, right }
}

export function computeDiff(left: string, right: string, options: DiffOptions = {}): DiffResult {
  const granularity = options.granularity ?? 'word'
  const warnings: string[] = []
  const leftLines = prepare(left, options)
  const rightLines = prepare(right, options)
  const chunks = diffArrays(
    leftLines.map(line => line.normalized),
    rightLines.map(line => line.normalized),
  )

  const rows: DiffRow[] = []
  let leftIndex = 0
  let rightIndex = 0
  let refinedPairs = 0
  let refineSkipped = false

  const pushEqual = (count: number) => {
    for (let i = 0; i < count; i++) {
      const l = leftLines[leftIndex++]!
      const r = rightLines[rightIndex++]!
      rows.push({
        type: 'equal',
        leftLine: l.lineNo,
        rightLine: r.lineNo,
        leftText: l.text,
        rightText: r.text,
        leftSegments: [{ text: l.text, changed: false }],
        rightSegments: [{ text: r.text, changed: false }],
        hunkId: null,
      })
    }
  }

  for (let c = 0; c < chunks.length; c++) {
    const chunk = chunks[c]!
    const count = chunk.value.length
    if (!chunk.added && !chunk.removed) {
      pushEqual(count)
      continue
    }
    if (chunk.removed) {
      const next = chunks[c + 1]
      const addedCount = next?.added ? next.value.length : 0
      const pairs = Math.min(count, addedCount)
      for (let i = 0; i < pairs; i++) {
        const l = leftLines[leftIndex++]!
        const r = rightLines[rightIndex++]!
        let segments: { left: DiffSegment[], right: DiffSegment[] }
        if (l.text.length > MAX_REFINE_LINE_LENGTH || r.text.length > MAX_REFINE_LINE_LENGTH || refinedPairs >= MAX_REFINE_PAIRS) {
          refineSkipped = true
          segments = refineSegments(l.text, r.text, 'line')
        } else {
          refinedPairs++
          segments = refineSegments(l.text, r.text, granularity)
        }
        rows.push({
          type: 'change',
          leftLine: l.lineNo,
          rightLine: r.lineNo,
          leftText: l.text,
          rightText: r.text,
          leftSegments: segments.left,
          rightSegments: segments.right,
          hunkId: null,
        })
      }
      for (let i = pairs; i < count; i++) {
        const l = leftLines[leftIndex++]!
        rows.push({
          type: 'remove',
          leftLine: l.lineNo,
          rightLine: null,
          leftText: l.text,
          rightText: null,
          leftSegments: [{ text: l.text, changed: true }],
          rightSegments: [],
          hunkId: null,
        })
      }
      if (next?.added) {
        for (let i = pairs; i < addedCount; i++) {
          const r = rightLines[rightIndex++]!
          rows.push({
            type: 'add',
            leftLine: null,
            rightLine: r.lineNo,
            leftText: null,
            rightText: r.text,
            leftSegments: [],
            rightSegments: [{ text: r.text, changed: true }],
            hunkId: null,
          })
        }
        c++
      }
      continue
    }
    // Pure addition chunk.
    for (let i = 0; i < count; i++) {
      const r = rightLines[rightIndex++]!
      rows.push({
        type: 'add',
        leftLine: null,
        rightLine: r.lineNo,
        leftText: null,
        rightText: r.text,
        leftSegments: [],
        rightSegments: [{ text: r.text, changed: true }],
        hunkId: null,
      })
    }
  }

  if (refineSkipped) {
    warnings.push('Một số dòng quá dài hoặc quá nhiều thay đổi: chỉ so theo dòng, không tinh chỉnh từ/ký tự.')
  }

  const hunks: DiffHunk[] = []
  let i = 0
  while (i < rows.length) {
    if (rows[i]!.type === 'equal') {
      i++
      continue
    }
    const rowStart = i
    let leftCount = 0
    let rightCount = 0
    let leftStart: number | null = null
    let rightStart: number | null = null
    while (i < rows.length && rows[i]!.type !== 'equal') {
      const row = rows[i]!
      row.hunkId = hunks.length
      if (row.leftLine !== null) {
        leftStart ??= row.leftLine
        leftCount++
      }
      if (row.rightLine !== null) {
        rightStart ??= row.rightLine
        rightCount++
      }
      i++
    }
    hunks.push({
      id: hunks.length,
      leftStart: leftStart ?? (rowStart > 0 ? (rows[rowStart - 1]!.leftLine ?? 0) + 1 : 1),
      leftCount,
      rightStart: rightStart ?? (rowStart > 0 ? (rows[rowStart - 1]!.rightLine ?? 0) + 1 : 1),
      rightCount,
      rowStart,
      rowEnd: i,
    })
  }

  const stats: DiffStats = {
    added: rows.filter(row => row.type === 'add').length,
    removed: rows.filter(row => row.type === 'remove').length,
    changed: rows.filter(row => row.type === 'change').length,
    unchanged: rows.filter(row => row.type === 'equal').length,
    hunks: hunks.length,
  }

  return { rows, hunks, stats, warnings }
}

export function createUnifiedPatch(
  left: string,
  right: string,
  options: { leftName?: string, rightName?: string, contextLines?: number } = {},
): string {
  return createTwoFilesPatch(
    options.leftName ?? 'original.txt',
    options.rightName ?? 'modified.txt',
    left,
    right,
    undefined,
    undefined,
    { context: options.contextLines ?? 3 },
  )
}

export function applyMerge(
  left: string,
  right: string,
  result: DiffResult,
  decisions: Record<number, 'left' | 'right'>,
): string {
  const lines: string[] = []
  for (const row of result.rows) {
    const decision = row.hunkId === null ? 'right' : (decisions[row.hunkId] ?? 'right')
    if (row.type === 'equal') lines.push(row.leftText ?? '')
    else if (row.type === 'add') {
      if (decision === 'right') lines.push(row.rightText ?? '')
    } else if (row.type === 'remove') {
      if (decision === 'left') lines.push(row.leftText ?? '')
    } else {
      lines.push((decision === 'left' ? row.leftText : row.rightText) ?? '')
    }
  }
  if (lines.length === 0) return ''
  const allLeft = result.hunks.length > 0 && result.hunks.every(hunk => decisions[hunk.id] === 'left')
  const trailingSource = allLeft ? left : right
  return lines.join('\n') + (trailingSource.endsWith('\n') ? '\n' : '')
}

export type FoldItem =
  | { kind: 'row', row: DiffRow, index: number }
  | { kind: 'fold', count: number, rowStart: number, rowEnd: number }

export function foldRows(result: DiffResult, contextLines: number): FoldItem[] {
  const keep = new Set<number>()
  result.rows.forEach((row, index) => {
    if (row.type !== 'equal') {
      for (let i = Math.max(0, index - contextLines); i <= Math.min(result.rows.length - 1, index + contextLines); i++) {
        keep.add(i)
      }
    }
  })
  const items: FoldItem[] = []
  let i = 0
  while (i < result.rows.length) {
    if (keep.has(i)) {
      items.push({ kind: 'row', row: result.rows[i]!, index: i })
      i++
    } else {
      const start = i
      while (i < result.rows.length && !keep.has(i)) i++
      items.push({ kind: 'fold', count: i - start, rowStart: start, rowEnd: i })
    }
  }
  return items
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function createStandaloneHtml(
  result: DiffResult,
  options: { title?: string, leftName?: string, rightName?: string } = {},
): string {
  const title = escapeHtml(options.title ?? 'DiffViet')
  const rowsHtml = result.rows.map((row) => {
    const left = row.leftText === null ? '' : `− ${escapeHtml(row.leftText)}`
    const right = row.rightText === null ? '' : `+ ${escapeHtml(row.rightText)}`
    if (row.type === 'equal') {
      return `<tr><td class="n">${row.leftLine ?? ''}</td><td>${escapeHtml(row.leftText ?? '')}</td><td class="n">${row.rightLine ?? ''}</td><td>${escapeHtml(row.rightText ?? '')}</td></tr>`
    }
    const leftClass = row.type === 'add' ? '' : ' class="del"'
    const rightClass = row.type === 'remove' ? '' : ' class="add"'
    return `<tr><td class="n">${row.leftLine ?? ''}</td><td${leftClass}>${left}</td><td class="n">${row.rightLine ?? ''}</td><td${rightClass}>${right}</td></tr>`
  }).join('\n')
  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body{font-family:system-ui,sans-serif;margin:2rem;color:#111}
table{border-collapse:collapse;width:100%;font-family:ui-monospace,monospace;font-size:13px}
td{border:1px solid #ddd;padding:2px 8px;white-space:pre-wrap;word-break:break-all;vertical-align:top}
td.n{width:3rem;text-align:right;color:#666;user-select:none}
td.add{background:#dcfce7;color:#14532d}td.del{background:#fee2e2;color:#7f1d1d}
</style></head><body>
<h1>${title}</h1>
<p>${escapeHtml(options.leftName ?? 'original')} ↔ ${escapeHtml(options.rightName ?? 'modified')} ·
+${result.stats.added} / −${result.stats.removed} / ${result.stats.changed} dòng sửa ·
Xuất từ DiffViet (xử lý tại trình duyệt).</p>
<table>${rowsHtml}</table>
</body></html>`
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, char => char.charCodeAt(0))
}

export interface SharePayload { left: string, right: string, options?: DiffOptions }

export async function encodeShareFragment(payload: SharePayload): Promise<string> {
  const json = JSON.stringify(payload)
  if (json.length > MAX_SHARE_CHARS) throw new Error('Nội dung quá lớn để chia sẻ qua link.')
  const bytes = new TextEncoder().encode(json)
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'))
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
    return `g.${bytesToBase64Url(compressed)}`
  }
  return `r.${bytesToBase64Url(bytes)}`
}

export async function decodeShareFragment(fragment: string): Promise<SharePayload> {
  if (fragment.length > MAX_SHARE_CHARS) throw new Error('Link chia sẻ quá dài.')
  const [kind, data] = [fragment.slice(0, 2), fragment.slice(2)]
  if (!data || (kind !== 'g.' && kind !== 'r.')) throw new Error('Link chia sẻ không hợp lệ.')
  let bytes = base64UrlToBytes(data)
  if (kind === 'g.') {
    if (typeof DecompressionStream === 'undefined') throw new Error('Trình duyệt không hỗ trợ giải nén link chia sẻ.')
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))
    bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  }
  const payload = JSON.parse(new TextDecoder().decode(bytes)) as SharePayload
  if (typeof payload.left !== 'string' || typeof payload.right !== 'string') {
    throw new Error('Link chia sẻ thiếu nội dung.')
  }
  return payload
}
