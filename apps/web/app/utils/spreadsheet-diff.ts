// Spreadsheet compare model (Walter 18/12): aligned grid rows/columns
// with per-cell state, change cards addressed by cell (B12), redline
// tokens per edited cell. Pure logic, unit-tested; SpreadsheetCompare.vue
// renders it. Values or formulas can be compared (XLSX/ODS formulas are
// captured by format-core; CSV/XLS fall back to values).
import { computeDiff } from '@diffviet/diff-core'
import type { DiffSegment } from '@diffviet/diff-core'
import type { SheetData } from '@diffviet/format-core/table'

export interface SheetSideData {
  name: string
  kind: string
  sizeBytes: number
  sheets: SheetData[]
}

export interface SheetDiffOptions {
  valueMode: 'value' | 'formula'
  granularity: 'smart' | 'word' | 'char'
  matchColumnsByHeader: boolean
  ignoreWhitespace: boolean
  ignoreCase: boolean
  hideUnchangedRows: boolean
  hideUnchangedCols: boolean
  keyColumn: string
}

export interface GridCell {
  left: string
  right: string
  state: 'same' | 'edited' | 'added' | 'removed'
  leftSegments: DiffSegment[]
  rightSegments: DiffSegment[]
}

export interface GridRow {
  /** Display row number (header = 1). */
  number: number
  type: 'header' | 'same' | 'edited' | 'added' | 'removed'
  cells: GridCell[]
}

export interface SheetChange {
  id: number
  sheet: string
  type: 'edited' | 'added' | 'removed'
  address: string
  rowNumber: number
  colIndex: number
  before: string
  after: string
}

export interface SheetGrid {
  name: string
  status: 'compared' | 'added' | 'removed'
  headers: string[]
  rows: GridRow[]
  /** Column indexes that contain at least one change. */
  changedCols: number[]
}

export interface SpreadsheetDiffResult {
  sheets: SheetGrid[]
  changes: SheetChange[]
  stats: { edited: number, added: number, removed: number }
}

export function columnLetter(index: number): string {
  let letter = ''
  let n = index
  do {
    letter = String.fromCharCode(65 + (n % 26)) + letter
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return letter
}

function normalize(value: string, options: SheetDiffOptions): string {
  let out = value
  if (options.ignoreWhitespace) out = out.replace(/\s+/g, ' ').trim()
  if (options.ignoreCase) out = out.toLowerCase()
  return out
}

function gridOf(sheet: SheetData | undefined, options: SheetDiffOptions): string[][] {
  if (!sheet) return []
  const values = [sheet.table.headers, ...sheet.table.rows]
  if (options.valueMode !== 'formula' || !sheet.formulas) return values
  return values.map((row, r) => row.map((value, c) => sheet.formulas![r]?.[c] || value))
}

function alignColumns(
  left: string[][], right: string[][], options: SheetDiffOptions,
): { headers: string[], leftCols: number[], rightCols: number[] } {
  const leftHeaders = left[0] ?? []
  const rightHeaders = right[0] ?? []
  if (!options.matchColumnsByHeader) {
    const width = Math.max(leftHeaders.length, rightHeaders.length)
    const cols = Array.from({ length: width }, (_, i) => i)
    return {
      headers: cols.map(i => rightHeaders[i] ?? leftHeaders[i] ?? columnLetter(i)),
      leftCols: cols,
      rightCols: cols,
    }
  }
  const headers = [...new Set([...leftHeaders, ...rightHeaders].filter(h => h !== ''))]
  // Trailing unnamed columns still compare by position.
  const unnamed = Math.max(leftHeaders.length, rightHeaders.length) - headers.length
  for (let i = 0; i < unnamed; i++) headers.push('')
  return {
    headers,
    leftCols: headers.map((h, i) => h === '' ? i : leftHeaders.indexOf(h)),
    rightCols: headers.map((h, i) => h === '' ? i : rightHeaders.indexOf(h)),
  }
}

function cellSegments(left: string, right: string, options: SheetDiffOptions) {
  const row = computeDiff(left, right, {
    granularity: options.granularity === 'char' ? 'char' : 'word',
  }).rows[0]
  return {
    leftSegments: row?.leftSegments ?? [{ text: left, changed: left !== right }],
    rightSegments: row?.rightSegments ?? [{ text: right, changed: left !== right }],
  }
}

export function buildSpreadsheetDiff(
  leftSheets: SheetData[],
  rightSheets: SheetData[],
  options: SheetDiffOptions,
): SpreadsheetDiffResult {
  const names = [...new Set([...leftSheets.map(s => s.name), ...rightSheets.map(s => s.name)])]
  const sheets: SheetGrid[] = []
  const changes: SheetChange[] = []
  const stats = { edited: 0, added: 0, removed: 0 }

  for (const name of names) {
    const leftSheet = leftSheets.find(s => s.name === name)
    const rightSheet = rightSheets.find(s => s.name === name)
    const status = !leftSheet ? 'added' : !rightSheet ? 'removed' : 'compared'
    const left = gridOf(leftSheet, options)
    const right = gridOf(rightSheet, options)
    const { headers, leftCols, rightCols } = alignColumns(left, right, options)
    const pick = (grid: string[][], cols: number[], row: number) =>
      cols.map(c => (c < 0 ? '' : grid[row]?.[c] ?? ''))
    const leftRows = left.slice(1).map((_, i) => pick(left, leftCols, i + 1))
    const rightRows = right.slice(1).map((_, i) => pick(right, rightCols, i + 1))

    // Row alignment: by key column value when chosen, else by position.
    const keyIndex = options.keyColumn ? headers.indexOf(options.keyColumn) : -1
    type Pair = { left: string[] | null, right: string[] | null }
    const pairs: Pair[] = []
    if (keyIndex >= 0 && status === 'compared') {
      const rightByKey = new Map(rightRows.map(row => [normalize(row[keyIndex] ?? '', options), row]))
      const usedRight = new Set<string[]>()
      for (const row of leftRows) {
        const match = rightByKey.get(normalize(row[keyIndex] ?? '', options))
        if (match && !usedRight.has(match)) { pairs.push({ left: row, right: match }); usedRight.add(match) }
        else pairs.push({ left: row, right: null })
      }
      for (const row of rightRows) if (!usedRight.has(row)) pairs.push({ left: null, right: row })
    } else {
      const count = Math.max(leftRows.length, rightRows.length)
      for (let i = 0; i < count; i++) {
        pairs.push({ left: leftRows[i] ?? null, right: rightRows[i] ?? null })
      }
    }

    const rows: GridRow[] = [{
      number: 1,
      type: 'header',
      cells: headers.map((header, c) => {
        const l = leftCols[c]! >= 0 ? (left[0]?.[leftCols[c]!] ?? '') : ''
        const r = rightCols[c]! >= 0 ? (right[0]?.[rightCols[c]!] ?? '') : ''
        const edited = normalize(l, options) !== normalize(r, options)
        return {
          left: l, right: r,
          state: edited ? 'edited' as const : 'same' as const,
          ...cellSegments(l, r, options),
        }
      }),
    }]
    const changedCols = new Set<number>()
    rows[0]!.cells.forEach((cell, c) => { if (cell.state === 'edited') changedCols.add(c) })

    pairs.forEach((pair, i) => {
      const number = i + 2
      const type: GridRow['type'] = !pair.left ? 'added' : !pair.right ? 'removed'
        : pair.left.some((value, c) => normalize(value, options) !== normalize(pair.right![c] ?? '', options))
          ? 'edited' : 'same'
      const cells: GridCell[] = headers.map((_, c) => {
        const l = pair.left?.[c] ?? ''
        const r = pair.right?.[c] ?? ''
        const state: GridCell['state'] = type === 'added' ? 'added'
          : type === 'removed' ? 'removed'
            : normalize(l, options) !== normalize(r, options) ? 'edited' : 'same'
        if (state !== 'same') changedCols.add(c)
        return { left: l, right: r, state, ...cellSegments(l, r, options) }
      })
      rows.push({ number, type, cells })
      if (type === 'edited') {
        cells.forEach((cell, c) => {
          if (cell.state !== 'edited') return
          stats.edited++
          changes.push({
            id: changes.length, sheet: name, type: 'edited',
            address: `${columnLetter(c)}${number}`, rowNumber: number, colIndex: c,
            before: cell.left, after: cell.right,
          })
        })
      } else if (type === 'added' || type === 'removed') {
        stats[type]++
        const row = (pair.right ?? pair.left)!
        changes.push({
          id: changes.length, sheet: name, type,
          address: `A${number}`, rowNumber: number, colIndex: 0,
          before: type === 'removed' ? row.filter(Boolean).join(' · ') : '',
          after: type === 'added' ? row.filter(Boolean).join(' · ') : '',
        })
      }
    })

    sheets.push({ name, status, headers, rows, changedCols: [...changedCols].sort((a, b) => a - b) })
  }
  return { sheets, changes, stats }
}

/** Rows/columns visible under the hide-unchanged options. */
export function visibleGrid(sheet: SheetGrid, options: SheetDiffOptions): { rows: GridRow[], cols: number[] } {
  const cols = sheet.headers.map((_, i) => i)
    .filter(i => !options.hideUnchangedCols || sheet.changedCols.includes(i))
  const rows = sheet.rows.filter(row =>
    row.type === 'header' || !options.hideUnchangedRows || row.type !== 'same')
  return { rows, cols: cols.length ? cols : [0] }
}
