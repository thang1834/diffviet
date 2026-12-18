// Multi-version comparison (Walter 18/12): the user configures how many
// versions to compare; every version after the first is diffed against
// version 1 (the original), so N versions produce N-1 pairs.

export interface ComparisonPair {
  /** Index of the base version (always 0). */
  base: number
  /** Index of the version compared against the base. */
  other: number
}

/** Clamp a configured version count into [min, max]; non-numbers -> min. */
export function clampVersionCount(value: unknown, min: number, max: number): number {
  const count = typeof value === 'number' ? Math.floor(value) : Number.NaN
  if (!Number.isFinite(count)) return min
  return Math.min(max, Math.max(min, count))
}

/** Pairs to diff for `count` versions: 1↔2, 1↔3, ... (0-based). */
export function comparisonPairs(count: number): ComparisonPair[] {
  const pairs: ComparisonPair[] = []
  for (let other = 1; other < count; other++) pairs.push({ base: 0, other })
  return pairs
}

/** Extra version indexes beyond the classic pair (2, 3, ... 0-based). */
export function extraVersionIndexes(count: number): number[] {
  return comparisonPairs(count).map(pair => pair.other).filter(other => other >= 2)
}

export interface PairRowLike {
  type: 'equal' | 'add' | 'remove' | 'change'
  leftLine: number | null
  rightLine: number | null
  leftText: string | null
  rightText: string | null
  leftSegments: { text: string, changed: boolean }[]
  rightSegments: { text: string, changed: boolean }[]
}

export interface AlignedCell {
  text: string | null
  segments: { text: string, changed: boolean }[]
  state: 'equal' | 'change' | 'add' | 'remove' | 'empty'
  line: number | null
}

export interface AlignedRow {
  key: string
  baseLine: number | null
  cells: AlignedCell[]
  changed: boolean
}

const emptyCell = (): AlignedCell => ({ text: null, segments: [], state: 'empty', line: null })

/**
 * Align N-1 pair diffs (each version vs the base) into one table whose
 * columns are the versions. Rows anchor on base lines; lines added by a
 * version become insertion rows after the preceding base line, zipped by
 * position across versions.
 */
export function alignMultiRows(pairRows: PairRowLike[][]): AlignedRow[] {
  const versionCount = pairRows.length + 1
  // Base lines in order, from the first pair that has them.
  const baseLines: { line: number, text: string, segments: PairRowLike['leftSegments'] }[] = []
  const seenBase = new Set<number>()
  for (const rows of pairRows) {
    for (const row of rows) {
      if (row.leftLine !== null && row.leftText !== null && !seenBase.has(row.leftLine)) {
        seenBase.add(row.leftLine)
        baseLines.push({ line: row.leftLine, text: row.leftText, segments: row.leftSegments })
      }
    }
  }
  baseLines.sort((a, b) => a.line - b.line)

  // Per version: cell by base line + insertions anchored after a base line (0 = before first).
  const byBase: Map<number, AlignedCell>[] = []
  const insertions: Map<number, AlignedCell[]>[] = []
  for (const rows of pairRows) {
    const map = new Map<number, AlignedCell>()
    const ins = new Map<number, AlignedCell[]>()
    let anchor = 0
    for (const row of rows) {
      if (row.type === 'add') {
        const list = ins.get(anchor) ?? []
        list.push({ text: row.rightText, segments: row.rightSegments, state: 'add', line: row.rightLine })
        ins.set(anchor, list)
        continue
      }
      if (row.leftLine === null) continue
      anchor = row.leftLine
      if (row.type === 'remove') {
        map.set(row.leftLine, { text: null, segments: [], state: 'remove', line: null })
      } else {
        map.set(row.leftLine, {
          text: row.rightText,
          segments: row.rightSegments,
          state: row.type === 'change' ? 'change' : 'equal',
          line: row.rightLine,
        })
      }
    }
    byBase.push(map)
    insertions.push(ins)
  }

  const aligned: AlignedRow[] = []
  const pushInsertions = (anchor: number) => {
    const lists = insertions.map(ins => ins.get(anchor) ?? [])
    const count = Math.max(0, ...lists.map(list => list.length))
    for (let i = 0; i < count; i++) {
      const cells: AlignedCell[] = [emptyCell()]
      for (let v = 0; v < pairRows.length; v++) cells.push(lists[v]?.[i] ?? emptyCell())
      aligned.push({ key: `ins-${anchor}-${i}`, baseLine: null, cells, changed: true })
    }
  }
  pushInsertions(0)
  for (const base of baseLines) {
    const cells: AlignedCell[] = [{
      text: base.text,
      segments: base.segments,
      state: 'equal',
      line: base.line,
    }]
    let changed = false
    for (let v = 0; v < pairRows.length; v++) {
      const cell = byBase[v]?.get(base.line) ?? emptyCell()
      cells.push(cell)
      if (cell.state !== 'equal') changed = true
    }
    if (changed) cells[0] = { ...cells[0]!, state: 'change' }
    aligned.push({ key: `base-${base.line}`, baseLine: base.line, cells, changed })
    pushInsertions(base.line)
  }
  void versionCount
  return aligned
}

/** Merged text from aligned rows, picking one version per row (default 1). */
export function mergedFromAligned(rows: AlignedRow[], picks: Record<string, number>): string {
  const lines: string[] = []
  for (const row of rows) {
    const pick = picks[row.key] ?? 1
    const cell = row.cells[pick] ?? row.cells[1]
    if (cell && cell.text !== null) lines.push(cell.text)
  }
  return lines.join('\n')
}
