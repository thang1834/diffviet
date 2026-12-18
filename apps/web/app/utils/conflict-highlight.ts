// Highlighting for 3-way merge conflict blocks: ours and theirs are each
// diffed against base (word granularity via diff-core) so changed lines
// get a row background and the changed words inside them a stronger
// segment highlight. The base column unions the changed ranges from both
// sides, so a base word edited by either side is marked.
import { computeDiff } from '@diffviet/diff-core'
import type { DiffRow, DiffSegment } from '@diffviet/diff-core'

export type ConflictLineKind = 'equal' | 'change' | 'add' | 'remove'

export interface ConflictLine {
  kind: ConflictLineKind
  segments: DiffSegment[]
}

export interface ConflictHighlight {
  base: ConflictLine[]
  ours: ConflictLine[]
  theirs: ConflictLine[]
}

function splitLines(text: string): string[] {
  if (text === '') return []
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** Lines of one side (ours/theirs) annotated against base. A line the
 *  side deleted stays as a 'remove' placeholder carrying the base text,
 *  so the deletion is visible instead of silently missing. */
function sideLines(rows: DiffRow[]): ConflictLine[] {
  return rows.map((row) => {
    switch (row.type) {
      case 'equal': return { kind: 'equal' as const, segments: row.rightSegments }
      case 'change': return { kind: 'change' as const, segments: row.rightSegments }
      case 'add': return { kind: 'add' as const, segments: row.rightSegments }
      case 'remove': return { kind: 'remove' as const, segments: row.leftSegments }
    }
  })
}

/** Union the changed character ranges of both sides over one base line. */
function unionSegments(baseLine: string, segmentSets: DiffSegment[][]): DiffSegment[] {
  const text = baseLine.normalize('NFC')
  const changed = new Array<boolean>(text.length).fill(false)
  for (const segments of segmentSets) {
    let pos = 0
    for (const segment of segments) {
      const segText = segment.text.normalize('NFC')
      if (segment.changed) {
        for (let i = 0; i < segText.length && pos + i < changed.length; i++) {
          changed[pos + i] = true
        }
      }
      pos += segText.length
    }
  }
  if (!changed.some(Boolean)) return [{ text: baseLine, changed: false }]
  const out: DiffSegment[] = []
  let start = 0
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || changed[i] !== changed[start]) {
      out.push({ text: text.slice(start, i), changed: changed[start]! })
      start = i
    }
  }
  return out
}

function baseLines(base: string, oursRows: DiffRow[], theirsRows: DiffRow[]): ConflictLine[] {
  return splitLines(base).map((line, index) => {
    const lineNo = index + 1
    const hits = [oursRows, theirsRows]
      .map(rows => rows.find(row => row.leftLine === lineNo))
      .filter((row): row is DiffRow => row !== undefined && row.type !== 'equal')
    if (!hits.length) return { kind: 'equal' as const, segments: [{ text: line, changed: false }] }
    const kind: ConflictLineKind = hits.some(row => row.type === 'change') ? 'change' : 'remove'
    return { kind, segments: unionSegments(line, hits.map(row => row.leftSegments)) }
  })
}

export function highlightConflict(base: string, ours: string, theirs: string): ConflictHighlight {
  const oursRows = computeDiff(base, ours, { granularity: 'word' }).rows
  const theirsRows = computeDiff(base, theirs, { granularity: 'word' }).rows
  return {
    base: baseLines(base, oursRows, theirsRows),
    ours: sideLines(oursRows),
    theirs: sideLines(theirsRows),
  }
}
