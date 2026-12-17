// Pure logic for the CodeMirror MergeView editor (#19). No CodeMirror
// import here: this module is unit-tested with node:test and must stay
// out of the lazy editor chunk. codemirror-merge.ts (dynamically
// imported only when the user enables the editor) adapts these helpers
// to the real MergeView.

export type MergeSide = 'left' | 'right'

/** Shape of a @codemirror/merge Chunk (positions are char offsets).
 *  `endA`/`endB` are the doc-safe ends; `toA`/`toB` may point one past
 *  the document end, so revert math must use the `end*` values. */
export interface ChunkRange {
  fromA: number
  toA: number
  endA: number
  fromB: number
  toB: number
  endB: number
}

/** True when an external value (sample load, swap, file open, share
 *  target) differs from what the editor currently shows and must be
 *  pushed in. Echoes of the editor's own edits compare equal, so the
 *  parent <-> editor sync cannot loop. */
export function needsExternalSync(editorDoc: string, incoming: string): boolean {
  return editorDoc !== incoming
}

/** Index of the chunk containing `pos` on `side`, or -1. A cursor on the
 *  boundary line after a chunk still counts as inside that chunk, which
 *  matches how users click at the end of a changed block. */
export function chunkIndexAtPosition(
  chunks: readonly ChunkRange[],
  side: MergeSide,
  pos: number,
): number {
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!
    const from = side === 'left' ? chunk.fromA : chunk.fromB
    const end = side === 'left' ? chunk.endA : chunk.endB
    // Empty side (pure insertion/deletion): the chunk is a point.
    if (from === end ? pos === from : pos >= from && pos <= end) return i
  }
  return -1
}

/** Pick the chunk an accept/reject toolbar action applies to: the chunk
 *  under the cursor in the focused editor, else the first chunk. */
export function pickChunkIndex(
  chunks: readonly ChunkRange[],
  focusSide: MergeSide,
  cursorPos: number,
): number {
  if (!chunks.length) return -1
  const atCursor = chunkIndexAtPosition(chunks, focusSide, cursorPos)
  return atCursor >= 0 ? atCursor : 0
}

export interface ChunkRevertChange {
  /** Editor that receives the change. */
  side: MergeSide
  from: number
  to: number
  insert: string
}

/**
 * Accept/reject one chunk by copying its text across:
 * - direction 'right-to-left' (accept the modified side): the left doc's
 *   chunk range is replaced with the right doc's chunk text.
 * - direction 'left-to-right' (reject the modified side): the right
 *   doc's chunk range is replaced with the left doc's chunk text.
 * After the change both sides hold identical text for that chunk, so
 * MergeView recomputes and the chunk disappears.
 */
export function chunkRevertChange(
  leftDoc: string,
  rightDoc: string,
  chunk: ChunkRange,
  direction: 'right-to-left' | 'left-to-right',
): ChunkRevertChange {
  // Mirrors MergeView's own revertClicked math: chunk `to*` positions
  // include the newline after the last changed line (and may point one
  // past the doc end), so the copied text drops that final newline and
  // re-adds it only when the destination range does not run to EOF.
  // Using endA/endB directly would glue lines together on insertions.
  const [side, source, dest, srcFrom, srcTo, destFrom, destTo] =
    direction === 'right-to-left'
      ? (['left', rightDoc, leftDoc, chunk.fromB, chunk.toB, chunk.fromA, chunk.toA] as const)
      : (['right', leftDoc, rightDoc, chunk.fromA, chunk.toA, chunk.fromB, chunk.toB] as const)
  let insert = source.slice(srcFrom, Math.max(srcFrom, srcTo - 1))
  if (srcFrom !== srcTo && destTo <= dest.length) insert += '\n'
  return { side, from: destFrom, to: Math.min(dest.length, destTo), insert }
}

/** Apply a revert change to a plain string (tests + sanity checks). */
export function applyRevertChange(doc: string, change: ChunkRevertChange): string {
  return doc.slice(0, change.from) + change.insert + doc.slice(change.to)
}
