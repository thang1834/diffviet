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
  /** Treat all quotation-mark styles (' " “ ” ‘ ’ « ») as the same. */
  ignoreQuoteStyles?: boolean
  /** Treat all dash styles (- – — ― −) as the same. */
  ignoreDashStyles?: boolean
  /** Literal words/phrases/characters removed before comparing. */
  ignorePhrases?: string[]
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
  for (const phrase of options.ignorePhrases ?? []) {
    if (phrase) value = value.split(phrase).join('')
  }
  if (options.ignoreQuoteStyles) value = value.replace(/['"\u2018\u2019\u201a\u201c\u201d\u201e\u00ab\u00bb\u2039\u203a`\u00b4]/g, '"')
  if (options.ignoreDashStyles) value = value.replace(/[-\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g, '-')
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

// --- Alignment refinement -------------------------------------------------
// Myers/patience/histogram minimize edit distance, but with duplicated
// lines several alignments share that distance and the engine may pick
// the unintuitive one: aaa/a/a/a -> a/b/a/a/a comes out as "remove aaa,
// keep a, add b and a" instead of "aaa edited to a, add b". realignRows
// re-aligns small windows around a remove/add pair separated by equal
// (duplicated) lines with a similarity-aware DP and keeps the result
// only when it is strictly cheaper, so a removed line and a similar
// added line become one change row. New change pairings require real
// similarity, so unrelated lines are never glued together; pairings the
// engine already made are always allowed to stay.

export type RealignRefine = (
  leftText: string,
  rightText: string,
) => { left: DiffSegment[], right: DiffSegment[] }

const REALIGN_MAX_WINDOW_ROWS = 40
const REALIGN_MAX_EVALUATIONS = 4000
const REALIGN_MAX_ITERATIONS = 200
const REALIGN_MIN_SIMILARITY = 0.3
const REALIGN_MIN_IMPROVEMENT = 0.05
const EQUAL_ROW_BONUS = -0.01

/** Character-LCS Dice similarity of two normalized lines, 0..1. */
function lineSimilarity(a: string, b: string, cache: Map<string, number>): number {
  if (a === b) return 1
  if (a === '' || b === '') return 0
  const key = `${a.length}:${a}\u0000${b}`
  const cached = cache.get(key)
  if (cached !== undefined) return cached
  let similarity: number
  if (Math.max(a.length, b.length) > 240) {
    // Long lines: word-set Dice is cheap and close enough for pairing.
    const wordsA = new Set(a.split(/\s+/).filter(Boolean))
    const wordsB = new Set(b.split(/\s+/).filter(Boolean))
    let shared = 0
    for (const word of wordsA) if (wordsB.has(word)) shared++
    similarity = wordsA.size + wordsB.size === 0
      ? 0
      : (2 * shared) / (wordsA.size + wordsB.size)
  } else {
    const dp = new Array<number>(b.length + 1).fill(0)
    for (let i = 1; i <= a.length; i++) {
      let diagonal = 0
      for (let j = 1; j <= b.length; j++) {
        const above = dp[j]!
        dp[j] = a[i - 1] === b[j - 1] ? diagonal + 1 : Math.max(dp[j]!, dp[j - 1]!)
        diagonal = above
      }
    }
    similarity = (2 * dp[b.length]!) / (a.length + b.length)
  }
  cache.set(key, similarity)
  return similarity
}

function changeRowCost(similarity: number): number {
  return Math.max(0.6, Math.min(1.9, 2 * (1 - similarity)))
}

interface RealignItem { lineNo: number, text: string, normalized: string }

function realignWindow(
  window: DiffRow[],
  options: DiffOptions,
  refineChange: RealignRefine,
  similarityCache: Map<string, number>,
): { rows: DiffRow[], improvement: number } | null {
  const leftItems: RealignItem[] = []
  const rightItems: RealignItem[] = []
  const originalPairs = new Map<string, DiffRow>()
  for (const row of window) {
    let leftIndex: number | null = null
    let rightIndex: number | null = null
    if (row.leftText !== null && row.leftLine !== null) {
      leftIndex = leftItems.length
      leftItems.push({
        lineNo: row.leftLine,
        text: row.leftText,
        normalized: normalizeForCompare(row.leftText, options),
      })
    }
    if (row.rightText !== null && row.rightLine !== null) {
      rightIndex = rightItems.length
      rightItems.push({
        lineNo: row.rightLine,
        text: row.rightText,
        normalized: normalizeForCompare(row.rightText, options),
      })
    }
    if (leftIndex !== null && rightIndex !== null) {
      originalPairs.set(`${leftIndex}:${rightIndex}`, row)
    }
  }

  const similarity = (i: number, j: number) =>
    lineSimilarity(leftItems[i]!.normalized, rightItems[j]!.normalized, similarityCache)

  let currentCost = 0
  for (const row of window) {
    if (row.type === 'equal') currentCost += EQUAL_ROW_BONUS
    else if (row.type === 'change') {
      currentCost += changeRowCost(lineSimilarity(
        normalizeForCompare(row.leftText ?? '', options),
        normalizeForCompare(row.rightText ?? '', options),
        similarityCache,
      ))
    } else currentCost += 1
  }

  const diagonalCost = (i: number, j: number): number | null => {
    if (leftItems[i]!.normalized === rightItems[j]!.normalized) return EQUAL_ROW_BONUS
    const sim = similarity(i, j)
    if (!originalPairs.has(`${i}:${j}`) && sim < REALIGN_MIN_SIMILARITY) return null
    return changeRowCost(sim)
  }

  const n = leftItems.length
  const m = rightItems.length
  const dp: number[][] = Array.from(
    { length: n + 1 },
    () => new Array<number>(m + 1).fill(Number.POSITIVE_INFINITY),
  )
  dp[n]![m] = 0
  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      if (i === n && j === m) continue
      let best = Number.POSITIVE_INFINITY
      if (i < n && j < m) {
        const cost = diagonalCost(i, j)
        if (cost !== null) best = Math.min(best, cost + dp[i + 1]![j + 1]!)
      }
      if (i < n) best = Math.min(best, 1 + dp[i + 1]![j]!)
      if (j < m) best = Math.min(best, 1 + dp[i]![j + 1]!)
      dp[i]![j] = best
    }
  }
  const improvement = currentCost - dp[0]![0]!
  if (improvement <= REALIGN_MIN_IMPROVEMENT) return null

  const rows: DiffRow[] = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    const target = dp[i]![j]!
    const diagonal = i < n && j < m ? diagonalCost(i, j) : null
    if (diagonal !== null && Math.abs(diagonal + dp[i + 1]![j + 1]! - target) < 1e-9) {
      const l = leftItems[i]!
      const r = rightItems[j]!
      const original = originalPairs.get(`${i}:${j}`)
      if (l.normalized === r.normalized) {
        rows.push(original?.type === 'equal'
          ? { ...original, hunkId: null }
          : {
              type: 'equal',
              leftLine: l.lineNo,
              rightLine: r.lineNo,
              leftText: l.text,
              rightText: r.text,
              leftSegments: [{ text: l.text, changed: false }],
              rightSegments: [{ text: r.text, changed: false }],
              hunkId: null,
            })
      } else if (original?.type === 'change') {
        rows.push({ ...original, hunkId: null })
      } else {
        const segments = refineChange(l.text, r.text)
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
      i++
      j++
    } else if (i < n && Math.abs(1 + dp[i + 1]![j]! - target) < 1e-9) {
      const l = leftItems[i]!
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
      i++
    } else {
      const r = rightItems[j]!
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
      j++
    }
  }
  return { rows, improvement }
}

/**
 * Slide alignments across duplicated equal lines so a removed line pairs
 * with a similar added line as one change row (see note above). Call
 * before buildHunks; every left/right line is consumed exactly once, in
 * order, so merge and line numbers stay exact.
 */
export function realignRows(
  inputRows: DiffRow[],
  options: DiffOptions = {},
  refineChange: RealignRefine = (leftText, rightText) => ({
    left: [{ text: leftText, changed: true }],
    right: [{ text: rightText, changed: true }],
  }),
): DiffRow[] {
  const rows: DiffRow[] = inputRows.map(row => ({ ...row, hunkId: null }))
  const similarityCache = new Map<string, number>()
  let evaluations = 0

  for (let iteration = 0; iteration < REALIGN_MAX_ITERATIONS; iteration++) {
    let best: { start: number, end: number, rows: DiffRow[], improvement: number } | null = null
    for (let start = 0; start < rows.length; start++) {
      const startType = rows[start]!.type
      if (startType !== 'remove' && startType !== 'add') continue
      const opposite = startType === 'remove' ? 'add' : 'remove'
      const limit = Math.min(rows.length, start + REALIGN_MAX_WINDOW_ROWS)
      for (let j = start + 1; j < limit; j++) {
        if (rows[j]!.type !== opposite || rows[j - 1]!.type === opposite) continue
        const between = rows.slice(start + 1, j)
        if (!between.some(row => row.type === 'equal')) continue
        let end = j + 1
        while (end < limit && rows[end]!.type === opposite) end++
        const window = rows.slice(start, end)
        // A slide is only possible when an added/removed line duplicates
        // an intervening equal line; skip everything else cheaply.
        const equalTexts = new Set(
          window
            .filter(row => row.type === 'equal')
            .map(row => normalizeForCompare(
              (startType === 'remove' ? row.leftText : row.rightText) ?? '',
              options,
            )),
        )
        const slides = window.some(row => row.type === opposite && equalTexts.has(
          normalizeForCompare(
            (startType === 'remove' ? row.rightText : row.leftText) ?? '',
            options,
          ),
        ))
        if (!slides) continue
        if (++evaluations > REALIGN_MAX_EVALUATIONS) return rows
        const result = realignWindow(window, options, refineChange, similarityCache)
        if (result && (!best || result.improvement > best.improvement)) {
          best = { start, end, rows: result.rows, improvement: result.improvement }
        }
      }
    }
    if (!best) return rows
    rows.splice(best.start, best.end - best.start, ...best.rows)
  }
  return rows
}

/**
 * Group changed rows into merge blocks ("khối"). A block is a run of
 * same-type changed rows (change / remove / add) with no equal row in
 * between: a changed pair followed by pure additions is TWO blocks, so
 * the block merge buttons never flip lines of a different kind than the
 * block the user pressed. Mutates row.hunkId to the owning block id.
 */
export function buildHunks(rows: DiffRow[]): DiffHunk[] {
  const hunks: DiffHunk[] = []
  let i = 0
  while (i < rows.length) {
    if (rows[i]!.type === 'equal') {
      i++
      continue
    }
    const rowStart = i
    const blockType = rows[i]!.type
    let leftCount = 0
    let rightCount = 0
    let leftStart: number | null = null
    let rightStart: number | null = null
    while (i < rows.length && rows[i]!.type === blockType) {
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
  return hunks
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
  const refineChange: RealignRefine = (leftText, rightText) => {
    if (leftText.length > MAX_REFINE_LINE_LENGTH || rightText.length > MAX_REFINE_LINE_LENGTH || refinedPairs >= MAX_REFINE_PAIRS) {
      refineSkipped = true
      return refineSegments(leftText, rightText, 'line')
    }
    refinedPairs++
    return refineSegments(leftText, rightText, granularity)
  }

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
        const segments = refineChange(l.text, r.text)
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

  const alignedRows = realignRows(rows, options, refineChange)

  if (refineSkipped) {
    warnings.push('Một số dòng quá dài hoặc quá nhiều thay đổi: chỉ so theo dòng, không tinh chỉnh từ/ký tự.')
  }

  const hunks = buildHunks(alignedRows)

  const stats: DiffStats = {
    added: alignedRows.filter(row => row.type === 'add').length,
    removed: alignedRows.filter(row => row.type === 'remove').length,
    changed: alignedRows.filter(row => row.type === 'change').length,
    unchanged: alignedRows.filter(row => row.type === 'equal').length,
    hunks: hunks.length,
  }

  return { rows: alignedRows, hunks, stats, warnings }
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

export type MergeSide = 'left' | 'right'

/**
 * Merge choices for applyMerge. The legacy shape is a plain hunk map
 * ({ [hunkId]: side }); the object shape adds per-row overrides keyed by
 * row index in result.rows, which win over the hunk choice. A row with
 * no choice defaults to 'right' (the modified side).
 * Per-row meaning: 'change' picks that side's text, 'remove' keeps the
 * line only on 'left', 'add' keeps the line only on 'right'.
 */
export type MergeDecisions =
  | Record<number, MergeSide>
  | { hunks?: Record<number, MergeSide>, rows?: Record<number, MergeSide> }

function splitDecisions(decisions: MergeDecisions): {
  hunks: Record<number, MergeSide>
  rows: Record<number, MergeSide>
} {
  if ('hunks' in decisions || 'rows' in decisions) {
    const object = decisions as { hunks?: Record<number, MergeSide>, rows?: Record<number, MergeSide> }
    return { hunks: object.hunks ?? {}, rows: object.rows ?? {} }
  }
  return { hunks: decisions as Record<number, MergeSide>, rows: {} }
}

/** Effective merge side for one row (row override > hunk choice > 'right'). */
export function rowMergeSide(
  result: DiffResult,
  decisions: MergeDecisions,
  rowIndex: number,
): MergeSide {
  const { hunks, rows } = splitDecisions(decisions)
  const row = result.rows[rowIndex]
  if (!row || row.type === 'equal') return 'right'
  return rows[rowIndex] ?? (row.hunkId === null ? 'right' : hunks[row.hunkId] ?? 'right')
}

/** 'left'/'right' when every changed row in the hunk agrees, else 'mixed'. */
export function hunkMergeState(
  result: DiffResult,
  decisions: MergeDecisions,
  hunkId: number,
): MergeSide | 'mixed' {
  const hunk = result.hunks[hunkId]
  if (!hunk) return 'right'
  let state: MergeSide | 'mixed' | null = null
  for (let index = hunk.rowStart; index < hunk.rowEnd; index++) {
    const side = rowMergeSide(result, decisions, index)
    if (state === null) state = side
    else if (state !== side) return 'mixed'
  }
  return state ?? 'right'
}

export function applyMerge(
  left: string,
  right: string,
  result: DiffResult,
  decisions: MergeDecisions,
): string {
  const lines: string[] = []
  result.rows.forEach((row, index) => {
    const decision = rowMergeSide(result, decisions, index)
    if (row.type === 'equal') lines.push(row.leftText ?? '')
    else if (row.type === 'add') {
      if (decision === 'right') lines.push(row.rightText ?? '')
    } else if (row.type === 'remove') {
      if (decision === 'left') lines.push(row.leftText ?? '')
    } else {
      lines.push((decision === 'left' ? row.leftText : row.rightText) ?? '')
    }
  })
  if (lines.length === 0) return ''
  const allLeft = result.hunks.length > 0
    && result.rows.every((row, index) => row.type === 'equal' || rowMergeSide(result, decisions, index) === 'left')
  const trailingSource = allLeft ? left : right
  return lines.join('\n') + (trailingSource.endsWith('\n') ? '\n' : '')
}

// --- Three-way merge (feature 58) -------------------------------------------
// Line-based diff3: diff base->ours and base->theirs into hunks over base
// line ranges, then group hunks whose ranges overlap. A group is clean when
// one side still equals base (take the other side) or both sides agree;
// anything else is a conflict the UI resolves per hunk via resolveMerge.
// Insertions are zero-width ranges: two different insertions at the same
// point conflict, an insertion strictly inside the other side's replaced
// range conflicts, but an insertion at a range boundary merges cleanly, as
// do edits to adjacent lines (ranges that only touch do not overlap).

export interface MergeOptions {
  oursLabel?: string
  theirsLabel?: string
  baseLabel?: string
  /** 'merge' = git-style markers; 'diff3' also shows the base section. */
  conflictStyle?: 'merge' | 'diff3'
  /** Defaults to the line ending detected from base (then ours, then theirs). */
  lineEnding?: '\n' | '\r\n'
}

export interface ResolveMergeOptions extends MergeOptions {
  /** Defaults to the merge result's trailingNewline (false for bare segments). */
  trailingNewline?: boolean
  /** What to emit for conflicts with no choice. Default 'markers'. */
  onUnresolved?: 'markers' | 'ours' | 'theirs' | 'base' | 'throw'
}

export interface MergeConflict {
  /** Matches MergeConflictSegment.conflictId; key for resolveMerge choices. */
  id: number
  /**
   * 1-based first base line of the conflict. For a pure-insertion conflict
   * (baseLines empty) it is the base line the insertions precede, or
   * baseLineCount + 1 when inserting at end of file.
   */
  baseStartLine: number
  baseLines: string[]
  oursLines: string[]
  theirsLines: string[]
}

export interface MergeCleanSegment {
  id: number
  type: 'clean'
  source: 'unchanged' | 'ours' | 'theirs' | 'both'
  baseStartLine: number
  baseLines: string[]
  /** Resolved output lines for this segment. */
  lines: string[]
}

export interface MergeConflictSegment {
  id: number
  type: 'conflict'
  conflictId: number
  baseStartLine: number
  baseLines: string[]
  oursLines: string[]
  theirsLines: string[]
}

export type MergeSegment = MergeCleanSegment | MergeConflictSegment

export interface MergeResult {
  /**
   * Final text when clean; with conflicts, unresolved hunks appear as
   * <<<<<<< / ======= / >>>>>>> marker blocks (never silently picked).
   */
  mergedText: string
  segments: MergeSegment[]
  conflicts: MergeConflict[]
  hasConflicts: boolean
  lineEnding: '\n' | '\r\n'
  trailingNewline: boolean
  oursLabel: string
  theirsLabel: string
  baseLabel: string
  conflictStyle: 'merge' | 'diff3'
}

export type MergeChoice =
  | 'ours'
  | 'theirs'
  | 'base'
  | { customLines: string[] }
  | { customText: string }

interface SideHunk {
  side: 'ours' | 'theirs'
  baseStart: number
  baseEnd: number
  lines: string[]
}

function sideHunks(baseLines: string[], sideLines: string[], side: 'ours' | 'theirs'): SideHunk[] {
  const chunks = diffArrays(baseLines, sideLines)
  const hunks: SideHunk[] = []
  let baseIndex = 0
  for (let c = 0; c < chunks.length; c++) {
    const chunk = chunks[c]!
    if (!chunk.added && !chunk.removed) {
      baseIndex += chunk.value.length
      continue
    }
    if (chunk.removed) {
      const next = chunks[c + 1]
      const addedLines = next?.added ? [...next.value] : []
      if (next?.added) c++
      hunks.push({ side, baseStart: baseIndex, baseEnd: baseIndex + chunk.value.length, lines: addedLines })
      baseIndex += chunk.value.length
      continue
    }
    // Pure insertion before base line baseIndex.
    hunks.push({ side, baseStart: baseIndex, baseEnd: baseIndex, lines: [...chunk.value] })
  }
  return hunks
}

interface MergeGroup {
  baseStart: number
  baseEnd: number
  ours: SideHunk[]
  theirs: SideHunk[]
}

function joinsGroup(group: MergeGroup, hunk: SideHunk): boolean {
  if (hunk.baseStart === hunk.baseEnd) {
    // Insertion: conflicts only strictly inside the group's base range, or
    // at the exact point of another insertion already in the group.
    if (group.baseStart < hunk.baseStart && hunk.baseStart < group.baseEnd) return true
    return [...group.ours, ...group.theirs].some(
      other => other.baseStart === other.baseEnd && other.baseStart === hunk.baseStart,
    )
  }
  // Range hunk: joins when it intersects the group's base range. A group
  // that is only an insertion at p intersects exactly when p is strictly
  // inside the hunk's range, which is the same test.
  return hunk.baseStart < group.baseEnd && group.baseStart < hunk.baseEnd
}

function groupSideLines(baseLines: string[], group: MergeGroup, hunks: SideHunk[]): string[] {
  const lines: string[] = []
  let cursor = group.baseStart
  for (const hunk of hunks) {
    lines.push(...baseLines.slice(cursor, hunk.baseStart))
    lines.push(...hunk.lines)
    cursor = Math.max(cursor, hunk.baseEnd)
  }
  lines.push(...baseLines.slice(cursor, group.baseEnd))
  return lines
}

function linesEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((line, index) => line === b[index])
}

function detectLineEnding(texts: string[]): '\n' | '\r\n' {
  for (const text of texts) {
    const crlf = text.match(/\r\n/g)?.length ?? 0
    const loneLf = (text.match(/\n/g)?.length ?? 0) - crlf
    if (crlf === 0 && loneLf === 0) continue
    return crlf > loneLf ? '\r\n' : '\n'
  }
  return '\n'
}

function detectTrailingNewline(base: string, ours: string, theirs: string): boolean {
  const has = (text: string) => /[\r\n]$/.test(text)
  if (has(ours) === has(theirs)) return has(ours)
  // Sides disagree: the side that changed it relative to base wins.
  return has(ours) !== has(base) ? has(ours) : has(theirs)
}

function conflictMarkerLines(
  segment: MergeConflictSegment,
  labels: { oursLabel: string, theirsLabel: string, baseLabel: string, conflictStyle: 'merge' | 'diff3' },
): string[] {
  const lines = [`<<<<<<< ${labels.oursLabel}`, ...segment.oursLines]
  if (labels.conflictStyle === 'diff3') lines.push(`||||||| ${labels.baseLabel}`, ...segment.baseLines)
  lines.push('=======', ...segment.theirsLines, `>>>>>>> ${labels.theirsLabel}`)
  return lines
}

function choiceLines(segment: MergeConflictSegment, choice: MergeChoice): string[] {
  if (choice === 'ours') return [...segment.oursLines]
  if (choice === 'theirs') return [...segment.theirsLines]
  if (choice === 'base') return [...segment.baseLines]
  if (typeof choice === 'object' && choice !== null) {
    if ('customLines' in choice && Array.isArray(choice.customLines)
      && choice.customLines.every(line => typeof line === 'string')) {
      return [...choice.customLines]
    }
    if ('customText' in choice && typeof choice.customText === 'string') {
      return splitLines(choice.customText)
    }
  }
  throw new Error(`Lựa chọn không hợp lệ cho xung đột ${segment.conflictId}.`)
}

function renderSegments(
  segments: MergeSegment[],
  choices: Record<number, MergeChoice>,
  render: {
    lineEnding: '\n' | '\r\n'
    trailingNewline: boolean
    onUnresolved: 'markers' | 'ours' | 'theirs' | 'base' | 'throw'
    oursLabel: string
    theirsLabel: string
    baseLabel: string
    conflictStyle: 'merge' | 'diff3'
  },
): string {
  const lines: string[] = []
  for (const segment of segments) {
    if (segment.type === 'clean') {
      lines.push(...segment.lines)
      continue
    }
    const choice = choices[segment.conflictId]
    if (choice !== undefined) {
      lines.push(...choiceLines(segment, choice))
    } else if (render.onUnresolved === 'markers') {
      lines.push(...conflictMarkerLines(segment, render))
    } else if (render.onUnresolved === 'throw') {
      throw new Error(`Xung đột ${segment.conflictId} chưa được chọn cách xử lý.`)
    } else {
      lines.push(...choiceLines(segment, render.onUnresolved))
    }
  }
  if (lines.length === 0) return ''
  return lines.join(render.lineEnding) + (render.trailingNewline ? render.lineEnding : '')
}

export function merge3(base: string, ours: string, theirs: string, options: MergeOptions = {}): MergeResult {
  const baseLines = splitLines(base)
  const allHunks = [
    ...sideHunks(baseLines, splitLines(ours), 'ours'),
    ...sideHunks(baseLines, splitLines(theirs), 'theirs'),
  ].sort((a, b) =>
    a.baseStart - b.baseStart
    || (a.baseEnd - a.baseStart) - (b.baseEnd - b.baseStart)
    || (a.side === b.side ? 0 : a.side === 'ours' ? -1 : 1))

  const groups: MergeGroup[] = []
  for (const hunk of allHunks) {
    const group = groups[groups.length - 1]
    if (group && joinsGroup(group, hunk)) {
      group.baseStart = Math.min(group.baseStart, hunk.baseStart)
      group.baseEnd = Math.max(group.baseEnd, hunk.baseEnd)
      group[hunk.side].push(hunk)
    } else {
      const fresh: MergeGroup = { baseStart: hunk.baseStart, baseEnd: hunk.baseEnd, ours: [], theirs: [] }
      fresh[hunk.side].push(hunk)
      groups.push(fresh)
    }
  }

  const segments: MergeSegment[] = []
  const conflicts: MergeConflict[] = []
  let cursor = 0
  const pushUnchanged = (end: number) => {
    if (end <= cursor) return
    const lines = baseLines.slice(cursor, end)
    segments.push({
      id: segments.length,
      type: 'clean',
      source: 'unchanged',
      baseStartLine: cursor + 1,
      baseLines: [...lines],
      lines,
    })
    cursor = end
  }

  for (const group of groups) {
    pushUnchanged(group.baseStart)
    const groupBaseLines = baseLines.slice(group.baseStart, group.baseEnd)
    const oursLines = groupSideLines(baseLines, group, group.ours)
    const theirsLines = groupSideLines(baseLines, group, group.theirs)
    const baseStartLine = group.baseStart + 1
    if (linesEqual(oursLines, theirsLines) || linesEqual(oursLines, groupBaseLines) || linesEqual(theirsLines, groupBaseLines)) {
      const source = linesEqual(oursLines, theirsLines)
        ? (linesEqual(oursLines, groupBaseLines) ? 'unchanged' : 'both')
        : linesEqual(oursLines, groupBaseLines) ? 'theirs' : 'ours'
      segments.push({
        id: segments.length,
        type: 'clean',
        source,
        baseStartLine,
        baseLines: groupBaseLines,
        lines: source === 'theirs' ? theirsLines : oursLines,
      })
    } else {
      const conflict: MergeConflict = {
        id: conflicts.length,
        baseStartLine,
        baseLines: [...groupBaseLines],
        oursLines: [...oursLines],
        theirsLines: [...theirsLines],
      }
      conflicts.push(conflict)
      segments.push({
        id: segments.length,
        type: 'conflict',
        conflictId: conflict.id,
        baseStartLine,
        baseLines: groupBaseLines,
        oursLines,
        theirsLines,
      })
    }
    cursor = Math.max(cursor, group.baseEnd)
  }
  pushUnchanged(baseLines.length)

  const lineEnding = options.lineEnding ?? detectLineEnding([base, ours, theirs])
  const trailingNewline = detectTrailingNewline(base, ours, theirs)
  const labels = {
    oursLabel: options.oursLabel ?? 'ours',
    theirsLabel: options.theirsLabel ?? 'theirs',
    baseLabel: options.baseLabel ?? 'base',
    conflictStyle: options.conflictStyle ?? 'merge',
  }
  return {
    mergedText: renderSegments(segments, {}, { lineEnding, trailingNewline, onUnresolved: 'markers', ...labels }),
    segments,
    conflicts,
    hasConflicts: conflicts.length > 0,
    lineEnding,
    trailingNewline,
    ...labels,
  }
}

/**
 * Build the final text from a merge3 result (preferred: carries line ending,
 * trailing newline and marker labels) or a bare segments array, applying the
 * UI's per-conflict choices keyed by conflict id. Conflicts without a choice
 * render as markers unless options.onUnresolved says otherwise.
 */
export function resolveMerge(
  result: MergeResult,
  choices?: Record<number, MergeChoice>,
  options?: ResolveMergeOptions,
): string
export function resolveMerge(
  segments: MergeSegment[],
  choices?: Record<number, MergeChoice>,
  options?: ResolveMergeOptions,
): string
export function resolveMerge(
  resultOrSegments: MergeResult | MergeSegment[],
  choices: Record<number, MergeChoice> = {},
  options: ResolveMergeOptions = {},
): string {
  const result = Array.isArray(resultOrSegments) ? null : resultOrSegments
  return renderSegments(result ? result.segments : (resultOrSegments as MergeSegment[]), choices, {
    lineEnding: options.lineEnding ?? result?.lineEnding ?? '\n',
    trailingNewline: options.trailingNewline ?? result?.trailingNewline ?? false,
    onUnresolved: options.onUnresolved ?? 'markers',
    oursLabel: options.oursLabel ?? result?.oursLabel ?? 'ours',
    theirsLabel: options.theirsLabel ?? result?.theirsLabel ?? 'theirs',
    baseLabel: options.baseLabel ?? result?.baseLabel ?? 'base',
    conflictStyle: options.conflictStyle ?? result?.conflictStyle ?? 'merge',
  })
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
