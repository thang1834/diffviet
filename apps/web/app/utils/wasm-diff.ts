// Convert Rust/WASM diff ops (packages/diff-wasm) into the DiffResult
// shape the UI already renders (feature #68). Normalization (ignore
// whitespace/case/diacritics/custom patterns, blank-line skipping) stays
// in TypeScript via diff-core's normalizeForCompare: the worker sends
// normalized lines to WASM and maps ops back onto the original text, so
// both engines honour identical options and only the line-matching
// algorithm differs. Word/char refinement inside change rows is a small
// token LCS here (jsdiff does it inside diff-core on the fallback path).
import { normalizeForCompare } from '@diffviet/diff-core'
import type { DiffHunk, DiffOptions, DiffResult, DiffRow, DiffSegment, Granularity } from '@diffviet/diff-core'

export type DiffAlgorithm = 'myers' | 'patience' | 'histogram'
export type EngineChoice = 'auto' | 'wasm' | 'jsdiff'

export interface WasmOp {
  tag: 'equal' | 'delete' | 'insert' | 'replace'
  oldStart: number
  oldLen: number
  newStart: number
  newLen: number
}

export interface WasmDiffOutput {
  algorithm: DiffAlgorithm
  ops: WasmOp[]
  hunks: { oldStart: number, oldCount: number, newStart: number, newCount: number }[]
  stats: { added: number, removed: number, unchanged: number, hunks: number }
}

export function parseWasmOutput(json: string): WasmDiffOutput {
  const parsed = JSON.parse(json) as WasmDiffOutput
  if (!parsed || !Array.isArray(parsed.ops) || !parsed.stats) {
    throw new Error('WASM diff returned an unexpected shape')
  }
  return parsed
}

interface PreparedLine { text: string, lineNo: number, normalized: string }

function splitLines(text: string): string[] {
  if (text === '') return []
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

export function prepareLines(text: string, options: DiffOptions): PreparedLine[] {
  return splitLines(text)
    .map((line, index) => ({ text: line, lineNo: index + 1, normalized: normalizeForCompare(line, options) }))
    .filter(line => !options.ignoreBlankLines || line.normalized.trim() !== '')
}

/** Text fed to WASM: normalized lines, trailing newline so similar's
 *  line tokenizer treats the final line like every other line. */
export function normalizedTextForWasm(text: string, options: DiffOptions): string {
  const lines = prepareLines(text, options)
  return lines.length ? `${lines.map(line => line.normalized).join('\n')}\n` : ''
}

const MAX_REFINE_LINE_LENGTH = 2000
const MAX_REFINE_TOKENS = 400
const MAX_REFINE_PAIRS = 500

function tokenize(text: string, granularity: Granularity): string[] {
  if (granularity === 'char') return [...text.normalize('NFC')]
  return text.normalize('NFC').split(/(\s+)/).filter(token => token !== '')
}

function refineSegments(
  leftText: string,
  rightText: string,
  granularity: Granularity,
): { left: DiffSegment[], right: DiffSegment[] } | null {
  if (granularity === 'line') return null
  const leftTokens = tokenize(leftText, granularity)
  const rightTokens = tokenize(rightText, granularity)
  if (leftTokens.length > MAX_REFINE_TOKENS || rightTokens.length > MAX_REFINE_TOKENS) return null
  // LCS lengths table, then backtrack into changed/unchanged segments.
  const rows = leftTokens.length
  const cols = rightTokens.length
  const dp: number[][] = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0))
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) {
      dp[i]![j] = leftTokens[i] === rightTokens[j]
        ? dp[i + 1]![j + 1]! + 1
        : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!)
    }
  }
  const left: DiffSegment[] = []
  const right: DiffSegment[] = []
  const push = (segments: DiffSegment[], text: string, changed: boolean) => {
    const last = segments[segments.length - 1]
    if (last && last.changed === changed) last.text += text
    else segments.push({ text, changed })
  }
  let i = 0
  let j = 0
  while (i < rows && j < cols) {
    if (leftTokens[i] === rightTokens[j]) {
      push(left, leftTokens[i]!, false)
      push(right, rightTokens[j]!, false)
      i++
      j++
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      push(left, leftTokens[i]!, true)
      i++
    } else {
      push(right, rightTokens[j]!, true)
      j++
    }
  }
  while (i < rows) push(left, leftTokens[i++]!, true)
  while (j < cols) push(right, rightTokens[j++]!, true)
  return { left, right }
}

export function buildResultFromWasmOps(
  left: string,
  right: string,
  options: DiffOptions,
  output: WasmDiffOutput,
): DiffResult {
  const granularity = options.granularity ?? 'word'
  const leftLines = prepareLines(left, options)
  const rightLines = prepareLines(right, options)
  const oldTotal = output.ops.reduce((sum, op) => sum + op.oldLen, 0)
  const newTotal = output.ops.reduce((sum, op) => sum + op.newLen, 0)
  if (oldTotal !== leftLines.length || newTotal !== rightLines.length) {
    throw new Error(`WASM ops do not tile the input (${oldTotal}/${leftLines.length}, ${newTotal}/${rightLines.length})`)
  }

  const rows: DiffRow[] = []
  let refinedPairs = 0
  let refineSkipped = false

  const pushChange = (l: PreparedLine, r: PreparedLine) => {
    let segments: { left: DiffSegment[], right: DiffSegment[] } | null = null
    if (l.text.length > MAX_REFINE_LINE_LENGTH || r.text.length > MAX_REFINE_LINE_LENGTH || refinedPairs >= MAX_REFINE_PAIRS) {
      refineSkipped = true
    } else {
      segments = refineSegments(l.text, r.text, granularity)
      if (segments) refinedPairs++
      else if (granularity !== 'line') refineSkipped = true
    }
    rows.push({
      type: 'change',
      leftLine: l.lineNo,
      rightLine: r.lineNo,
      leftText: l.text,
      rightText: r.text,
      leftSegments: segments?.left ?? [{ text: l.text, changed: true }],
      rightSegments: segments?.right ?? [{ text: r.text, changed: true }],
      hunkId: null,
    })
  }
  const pushRemove = (l: PreparedLine) => rows.push({
    type: 'remove', leftLine: l.lineNo, rightLine: null,
    leftText: l.text, rightText: null,
    leftSegments: [{ text: l.text, changed: true }], rightSegments: [], hunkId: null,
  })
  const pushAdd = (r: PreparedLine) => rows.push({
    type: 'add', leftLine: null, rightLine: r.lineNo,
    leftText: null, rightText: r.text,
    leftSegments: [], rightSegments: [{ text: r.text, changed: true }], hunkId: null,
  })

  // Coalesce a delete immediately followed by an insert into one
  // replace block so pairing matches the jsdiff path's change rows.
  const blocks: { oldStart: number, oldLen: number, newStart: number, newLen: number, equal: boolean }[] = []
  for (let i = 0; i < output.ops.length; i++) {
    const op = output.ops[i]!
    const next = output.ops[i + 1]
    if (op.tag === 'delete' && next?.tag === 'insert') {
      blocks.push({ oldStart: op.oldStart, oldLen: op.oldLen, newStart: next.newStart, newLen: next.newLen, equal: false })
      i++
    } else {
      blocks.push({ ...op, equal: op.tag === 'equal' })
    }
  }

  for (const block of blocks) {
    if (block.equal) {
      for (let k = 0; k < block.oldLen; k++) {
        const l = leftLines[block.oldStart + k]!
        const r = rightLines[block.newStart + k]!
        rows.push({
          type: 'equal', leftLine: l.lineNo, rightLine: r.lineNo,
          leftText: l.text, rightText: r.text,
          leftSegments: [{ text: l.text, changed: false }],
          rightSegments: [{ text: r.text, changed: false }],
          hunkId: null,
        })
      }
      continue
    }
    const pairs = Math.min(block.oldLen, block.newLen)
    for (let k = 0; k < pairs; k++) {
      pushChange(leftLines[block.oldStart + k]!, rightLines[block.newStart + k]!)
    }
    for (let k = pairs; k < block.oldLen; k++) pushRemove(leftLines[block.oldStart + k]!)
    for (let k = pairs; k < block.newLen; k++) pushAdd(rightLines[block.newStart + k]!)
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

  const warnings: string[] = []
  if (refineSkipped) {
    warnings.push('Một số dòng quá dài hoặc quá nhiều thay đổi: chỉ so theo dòng, không tinh chỉnh từ/ký tự.')
  }
  return {
    rows,
    hunks,
    stats: {
      added: rows.filter(row => row.type === 'add').length,
      removed: rows.filter(row => row.type === 'remove').length,
      changed: rows.filter(row => row.type === 'change').length,
      unchanged: rows.filter(row => row.type === 'equal').length,
      hunks: hunks.length,
    },
    warnings,
  }
}
