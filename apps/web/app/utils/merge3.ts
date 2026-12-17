// Three-way merge adapter (phase 4, feature 58).
//
// diff-core API (landed on the parallel branch while this UI was built):
//   merge3(base, ours, theirs) -> { mergedText, conflicts, segments, ... }
//     conflicts: { id: number, baseLines, oursLines, theirsLines }
//     segments:  { type: 'clean', lines } | { type: 'conflict', conflictId }
//   resolveMerge(result, choices: Record<number, choice>) -> string
// This adapter detects them at runtime through a namespace import (so the
// web branch also typechecks/builds if merged before diff-core) and
// falls back to the local line-based implementation below, which follows
// the same normalized result shape. The raw diff-core result is kept so
// resolveMerge receives exactly the object it produced.
import * as diffCore from '@diffviet/diff-core'

export type MergeChoice = 'ours' | 'theirs' | 'base'

export interface MergeConflict {
  id: string
  base: string
  ours: string
  theirs: string
}

export interface MergeSegment {
  type: 'stable' | 'resolved' | 'conflict'
  /** Text for stable/resolved segments. */
  text: string
  /** Set when type === 'conflict'. */
  conflictId?: string
}

export interface Merge3Result {
  mergedText: string
  conflicts: MergeConflict[]
  segments: MergeSegment[]
  /** Which engine produced this result (shown in the UI for honesty). */
  source: 'diff-core' | 'local-fallback'
  /** Raw diff-core MergeResult, passed back to resolveMerge untouched. */
  coreResult?: unknown
}

interface CoreMerge3 {
  merge3?: (base: string, ours: string, theirs: string) => unknown
  resolveMerge?: (result: unknown, choices: Record<string, MergeChoice>) => unknown
}

const core = diffCore as unknown as CoreMerge3

export const hasCoreMerge3 = typeof core.merge3 === 'function'

function splitLines(text: string): string[] {
  if (text === '') return []
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

interface Edit {
  /** Base range [start, end) replaced by `lines` (start === end = insert). */
  start: number
  end: number
  lines: string[]
}

/** Line edits base -> other, derived from diff-core computeDiff hunks. */
function editsFrom(base: string, other: string): Edit[] {
  const result = diffCore.computeDiff(base, other, { granularity: 'line' })
  const edits: Edit[] = []
  let basePos = 0
  let current: Edit | null = null
  const flush = () => {
    if (current) edits.push(current)
    current = null
  }
  for (const row of result.rows) {
    if (row.type === 'equal') {
      flush()
      basePos++
      continue
    }
    if (!current) current = { start: basePos, end: basePos, lines: [] }
    if (row.type === 'remove' || row.type === 'change') {
      basePos++
      current.end = basePos
    }
    if ((row.type === 'add' || row.type === 'change') && row.rightText !== null) {
      current.lines.push(row.rightText)
    }
  }
  flush()
  return edits
}

function applyEdits(baseLines: string[], from: number, to: number, edits: Edit[]): string[] {
  const out: string[] = []
  let pos = from
  for (const edit of edits) {
    while (pos < edit.start && pos < to) out.push(baseLines[pos++]!)
    out.push(...edit.lines)
    pos = Math.max(pos, edit.end)
  }
  while (pos < to) out.push(baseLines[pos++]!)
  return out
}

function editsOverlap(a: Edit, b: Edit): boolean {
  // Ranges intersect, both insert at the same point, or an insertion
  // lands strictly inside the other side's replaced range.
  if (a.start < b.end && b.start < a.end) return true
  if (a.start === a.end && b.start === b.end) return a.start === b.start
  if (a.start === a.end) return a.start > b.start && a.start < b.end
  if (b.start === b.end) return b.start > a.start && b.start < a.end
  return false
}

function conflictText(conflict: MergeConflict): string {
  const block = (label: string, text: string) =>
    text === '' ? `${label}\n` : `${label}\n${text}\n`
  return (
    block('<<<<<<< ours', conflict.ours)
    + '=======\n'
    + block('>>>>>>> theirs', conflict.theirs)
  ).replace(/\n$/, '')
}

/** Local line-based three-way merge (fallback until diff-core ships). */
export function merge3Local(base: string, ours: string, theirs: string): Merge3Result {
  const baseLines = splitLines(base)
  const oursEdits = editsFrom(base, ours)
  const theirsEdits = editsFrom(base, theirs)

  // Group overlapping edits from both sides into regions.
  interface Region { start: number, end: number, ours: Edit[], theirs: Edit[] }
  const regions: Region[] = []
  const tagged = [
    ...oursEdits.map(edit => ({ edit, side: 'ours' as const })),
    ...theirsEdits.map(edit => ({ edit, side: 'theirs' as const })),
  ].sort((a, b) => a.edit.start - b.edit.start || a.edit.end - b.edit.end)
  for (const { edit, side } of tagged) {
    const last = regions[regions.length - 1]
    const overlaps = last && [...last.ours, ...last.theirs].some(other => editsOverlap(other, edit))
    if (last && overlaps) {
      last.start = Math.min(last.start, edit.start)
      last.end = Math.max(last.end, edit.end)
      last[side].push(edit)
    } else {
      const region: Region = { start: edit.start, end: edit.end, ours: [], theirs: [] }
      region[side].push(edit)
      regions.push(region)
    }
  }

  const segments: MergeSegment[] = []
  const conflicts: MergeConflict[] = []
  let pos = 0
  const pushStable = (to: number) => {
    if (to > pos) segments.push({ type: 'stable', text: baseLines.slice(pos, to).join('\n') })
    pos = Math.max(pos, to)
  }
  for (const region of regions) {
    pushStable(region.start)
    const baseText = baseLines.slice(region.start, region.end).join('\n')
    const oursText = applyEdits(baseLines, region.start, region.end, region.ours).join('\n')
    const theirsText = applyEdits(baseLines, region.start, region.end, region.theirs).join('\n')
    if (oursText === theirsText) {
      if (oursText !== '') segments.push({ type: 'resolved', text: oursText })
    } else if (oursText === baseText) {
      if (theirsText !== '') segments.push({ type: 'resolved', text: theirsText })
    } else if (theirsText === baseText) {
      if (oursText !== '') segments.push({ type: 'resolved', text: oursText })
    } else {
      const conflict: MergeConflict = {
        id: `conflict-${conflicts.length + 1}`,
        base: baseText,
        ours: oursText,
        theirs: theirsText,
      }
      conflicts.push(conflict)
      segments.push({ type: 'conflict', text: '', conflictId: conflict.id })
    }
    pos = Math.max(pos, region.end)
  }
  pushStable(baseLines.length)

  return {
    mergedText: renderSegments(segments, conflicts, {}),
    conflicts,
    segments,
    source: 'local-fallback',
  }
}

function renderSegments(
  segments: MergeSegment[],
  conflicts: MergeConflict[],
  choices: Record<string, MergeChoice>,
): string {
  const byId = new Map(conflicts.map(conflict => [conflict.id, conflict]))
  const parts: string[] = []
  for (const segment of segments) {
    if (segment.type !== 'conflict') {
      if (segment.text !== '') parts.push(segment.text)
      continue
    }
    const conflict = segment.conflictId ? byId.get(segment.conflictId) : undefined
    if (!conflict) continue
    const choice = choices[conflict.id]
    if (!choice) parts.push(conflictText(conflict))
    else if (conflict[choice] !== '') parts.push(conflict[choice])
  }
  return parts.length ? `${parts.join('\n')}\n` : ''
}

/** Resolve conflicts by per-conflict choice; unresolved keep markers. */
export function resolveMergeLocal(
  result: Merge3Result,
  choices: Record<string, MergeChoice>,
): string {
  if (!result.segments.length) return result.mergedText
  return renderSegments(result.segments, result.conflicts, choices)
}

// --- tolerant normalization of the expected diff-core output -------------

function asText(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(item => String(item)).join('\n')
  return ''
}

function pick(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (record[key] !== undefined) return record[key]
  }
  return undefined
}

function normalizeCoreResult(raw: unknown): Merge3Result | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const mergedText = asText(pick(record, ['mergedText', 'merged', 'text', 'result']))
  const rawConflicts = Array.isArray(record.conflicts) ? record.conflicts : []
  const conflicts: MergeConflict[] = rawConflicts.map((item, index) => {
    const entry = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    return {
      id: String(pick(entry, ['id', 'conflictId']) ?? `conflict-${index + 1}`),
      base: asText(pick(entry, ['base', 'baseText', 'baseLines'])),
      ours: asText(pick(entry, ['ours', 'oursText', 'oursLines', 'left', 'leftText'])),
      theirs: asText(pick(entry, ['theirs', 'theirsText', 'theirsLines', 'right', 'rightText'])),
    }
  })
  const rawSegments = Array.isArray(record.segments) ? record.segments : []
  const segments: MergeSegment[] = rawSegments.map((item) => {
    const entry = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const kind = String(pick(entry, ['type', 'kind', 'status']) ?? 'stable')
    const conflictRef = pick(entry, ['conflictId', 'conflictIndex', 'conflict'])
    const conflictId = typeof conflictRef === 'number'
      ? conflicts[conflictRef]?.id
      : conflictRef !== undefined ? String(conflictRef) : undefined
    const isConflict = kind === 'conflict' || conflictId !== undefined
    return {
      type: isConflict ? 'conflict' as const : kind === 'resolved' || kind === 'clean' ? 'resolved' as const : 'stable' as const,
      text: asText(pick(entry, ['text', 'lines', 'value'])),
      ...(isConflict && conflictId ? { conflictId } : {}),
    }
  })
  if (!mergedText && !segments.length) return null
  return {
    mergedText: mergedText || renderSegments(segments, conflicts, {}),
    conflicts,
    segments,
    source: 'diff-core',
    coreResult: raw,
  }
}

/** merge3 via diff-core when available, local fallback otherwise. */
export function runMerge3(base: string, ours: string, theirs: string): Merge3Result {
  if (core.merge3) {
    try {
      const normalized = normalizeCoreResult(core.merge3(base, ours, theirs))
      if (normalized) return normalized
    } catch {
      // Fall through to the local implementation rather than failing UI.
    }
  }
  return merge3Local(base, ours, theirs)
}

/** resolveMerge via diff-core when available, local rendering otherwise. */
export function runResolveMerge(
  result: Merge3Result,
  choices: Record<string, MergeChoice>,
): string {
  if (result.source === 'diff-core' && core.resolveMerge) {
    try {
      // diff-core keys choices by numeric conflict id; our ids are the
      // string form of those numbers, which JS objects treat identically.
      const resolved = core.resolveMerge(result.coreResult ?? result, choices)
      if (typeof resolved === 'string') return resolved
      if (resolved && typeof resolved === 'object') {
        const text = asText(pick(resolved as Record<string, unknown>, ['mergedText', 'merged', 'text']))
        if (text) return text
      }
    } catch {
      // Fall through to local segment rendering.
    }
  }
  return resolveMergeLocal(result, choices)
}
