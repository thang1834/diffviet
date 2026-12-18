// Document compare model (Walter 18/12): pages of lines diffed with the
// shared diff-core, flattened into a change-card list (added / removed /
// replaced with before-after text) plus redline tokens. Pure logic so it
// is unit-testable without the DOM; DocumentCompare.vue renders it.
import { computeDiff } from '@diffviet/diff-core'
import type { DiffRow, DiffSegment } from '@diffviet/diff-core'

export interface DocLine {
  text: string
  kind?: 'heading' | 'paragraph' | 'table-row' | 'list-item'
  bold?: boolean
  italic?: boolean
}

export interface DocPage {
  label: string
  lines: DocLine[]
}

/** One parsed document side, handed from FormatTool to DocumentCompare. */
export interface DocSideData {
  name: string
  kind: string
  sizeBytes: number
  pages: DocPage[]
  bytes: Uint8Array | null
  pdf: {
    primitives: any[]
    pageDims: { width: number, height: number }[]
    embeddedImages: number
  } | null
}

export type DocGranularity = 'smart' | 'word' | 'char'

export interface DocDiffOptions {
  granularity: DocGranularity
  ignoreWhitespace: boolean
  ignoreCase: boolean
}

export interface DocChange {
  id: number
  /** 1-based page/slide number the change sits on. */
  page: number
  type: 'added' | 'removed' | 'replaced'
  before: string
  after: string
  /** Row index inside that page's aligned rows (for scroll-to). */
  rowIndex: number
}

export interface DocPageDiff {
  index: number
  label: string
  rows: DiffRow[]
  /** Line metadata aligned with rows (null = placeholder side). */
  leftMeta: (DocLine | null)[]
  rightMeta: (DocLine | null)[]
}

export interface DocDiffResult {
  pages: DocPageDiff[]
  changes: DocChange[]
  stats: { added: number, removed: number, replaced: number }
}

function changedText(segments: DiffSegment[]): string {
  // Span from the first to the last changed segment so spaces and short
  // unchanged words between fragments survive ("15 ngày" not "15ngày").
  const first = segments.findIndex(s => s.changed)
  if (first < 0) return ''
  let last = first
  segments.forEach((s, i) => { if (s.changed) last = i })
  return segments.slice(first, last + 1).map(s => s.text).join('').trim()
}

// A change row whose changed segments cover (nearly) the whole line reads
// better as a full before/after than as scattered fragments.
function sideText(segments: DiffSegment[], line: string | null): string {
  const changed = changedText(segments)
  if (!changed) return (line ?? '').trim()
  if (line && changed.length >= line.trim().length * 0.85) return line.trim()
  return changed
}

export function buildDocumentDiff(
  leftPages: DocPage[],
  rightPages: DocPage[],
  options: DocDiffOptions,
): DocDiffResult {
  const count = Math.max(leftPages.length, rightPages.length)
  const pages: DocPageDiff[] = []
  const changes: DocChange[] = []
  const stats = { added: 0, removed: 0, replaced: 0 }
  for (let i = 0; i < count; i++) {
    const left = leftPages[i]
    const right = rightPages[i]
    const result = computeDiff(
      (left?.lines ?? []).map(l => l.text).join('\n'),
      (right?.lines ?? []).map(l => l.text).join('\n'),
      {
        // Smart = word segments, but whole-line replacements when the
        // changed part dominates (see sideText); char is literal.
        granularity: options.granularity === 'char' ? 'char' : 'word',
        ignoreWhitespace: options.ignoreWhitespace ? 'all' : 'none',
        ignoreCase: options.ignoreCase,
      },
    )
    const leftMeta = result.rows.map(row =>
      row.leftLine !== null ? (left?.lines[row.leftLine - 1] ?? null) : null)
    const rightMeta = result.rows.map(row =>
      row.rightLine !== null ? (right?.lines[row.rightLine - 1] ?? null) : null)
    pages.push({
      index: i + 1,
      label: right?.label ?? left?.label ?? `${i + 1}`,
      rows: result.rows,
      leftMeta,
      rightMeta,
    })
    result.rows.forEach((row, rowIndex) => {
      if (row.type === 'equal') return
      if (row.type === 'add') {
        stats.added++
        changes.push({ id: changes.length, page: i + 1, type: 'added', before: '', after: (row.rightText ?? '').trim(), rowIndex })
      } else if (row.type === 'remove') {
        stats.removed++
        changes.push({ id: changes.length, page: i + 1, type: 'removed', before: (row.leftText ?? '').trim(), after: '', rowIndex })
      } else {
        stats.replaced++
        changes.push({
          id: changes.length,
          page: i + 1,
          type: 'replaced',
          before: sideText(row.leftSegments, row.leftText),
          after: sideText(row.rightSegments, row.rightText),
          rowIndex,
        })
      }
    })
  }
  return { pages, changes, stats }
}

export interface RedlineToken { text: string, type: 'same' | 'removed' | 'added' }

/** One redline line per aligned row: removed fragments struck through,
 *  added fragments inline right after the fragment they replace. */
export function redlineTokens(row: DiffRow): RedlineToken[] {
  if (row.type === 'equal') return [{ text: row.leftText ?? row.rightText ?? '', type: 'same' }]
  if (row.type === 'remove') return [{ text: row.leftText ?? '', type: 'removed' }]
  if (row.type === 'add') return [{ text: row.rightText ?? '', type: 'added' }]
  const addedParts = row.rightSegments.filter(s => s.changed).map(s => s.text)
  const tokens: RedlineToken[] = []
  let addedAt = 0
  for (const segment of row.leftSegments) {
    if (!segment.changed) {
      tokens.push({ text: segment.text, type: 'same' })
    } else {
      tokens.push({ text: segment.text, type: 'removed' })
      if (addedAt < addedParts.length) tokens.push({ text: addedParts[addedAt++]!, type: 'added' })
    }
  }
  while (addedAt < addedParts.length) tokens.push({ text: addedParts[addedAt++]!, type: 'added' })
  return tokens
}

/** Heading heuristic for PDF lines (DOCX carries real block kinds). */
export function isHeadingLine(line: DocLine | null, text: string): boolean {
  if (!text.trim()) return false
  if (line?.kind === 'heading') return true
  if (line?.bold && text.trim().length <= 90) return true
  const trimmed = text.trim()
  if (/^(điều|chương|mục|phần|article|chapter|section)\s+[\divxlc]/i.test(trimmed) && trimmed.length <= 90) return true
  const letters = trimmed.replace(/[^A-Za-zÀ-ỹ]/g, '')
  return trimmed.length <= 70 && letters.length >= 4 && letters === letters.toUpperCase()
}
