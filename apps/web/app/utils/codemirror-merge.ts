// CodeMirror 6 MergeView adapter (#19, ADR-0004).
//
// This module is ONLY reached through a dynamic import() from
// CodeMirrorMerge.vue after the user toggles the editor on, so
// @codemirror/* lands in a lazy chunk and never in the initial bundle
// of a tool page (budget: docs/03-backend-data/codemirror-evaluation.md).
// No language packages: syntax packs would each add tens of KB gzip and
// must be lazy per format if they ever land.
import { MergeView, getChunks, goToNextChunk, goToPreviousChunk } from '@codemirror/merge'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { EditorView, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view'
import {
  chunkRevertChange,
  needsExternalSync,
  pickChunkIndex,
} from './merge-editor-logic'
import type { MergeSide } from './merge-editor-logic'

export interface MergeEditorHandle {
  /** Push an external value in (no-op when it already matches). */
  setDoc: (side: MergeSide, text: string) => void
  getDoc: (side: MergeSide) => string
  chunkCount: () => number
  /** Accept (right-to-left) or reject (left-to-right) the chunk under
   *  the cursor, falling back to the first chunk. Returns false when
   *  there is nothing to merge. */
  revertChunkAtCursor: (direction: 'right-to-left' | 'left-to-right') => boolean
  goToChunk: (delta: 1 | -1) => void
  destroy: () => void
}

export function createMergeEditor(options: {
  parent: HTMLElement
  left: string
  right: string
  leftLabel: string
  rightLabel: string
  onChange: (side: MergeSide, text: string) => void
}): MergeEditorHandle {
  const extensionsFor = (side: MergeSide, label: string) => [
    lineNumbers(),
    highlightActiveLine(),
    history(),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false' }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) options.onChange(side, update.state.doc.toString())
    }),
    EditorView.theme({
      '&': { fontSize: '13px', height: '100%' },
      '.cm-content': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' },
      '&.cm-focused': { outline: '2px solid #0f766e', outlineOffset: '-2px' },
    }),
  ]

  const view = new MergeView({
    a: { doc: options.left, extensions: extensionsFor('left', options.leftLabel) },
    b: { doc: options.right, extensions: extensionsFor('right', options.rightLabel) },
    parent: options.parent,
    // Per-chunk revert buttons between the editors (copy left chunk to
    // right = reject that change). The toolbar in CodeMirrorMerge.vue
    // adds the keyboard-accessible accept direction on top.
    revertControls: 'a-to-b',
    highlightChanges: true,
    gutter: true,
    collapseUnchanged: { margin: 3, minSize: 6 },
  })

  const editorFor = (side: MergeSide) => (side === 'left' ? view.a : view.b)

  return {
    setDoc(side, text) {
      const editor = editorFor(side)
      const current = editor.state.doc.toString()
      if (!needsExternalSync(current, text)) return
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: text },
      })
    },
    getDoc: side => editorFor(side).state.doc.toString(),
    chunkCount: () => view.chunks.length,
    revertChunkAtCursor(direction) {
      const chunks = view.chunks
      if (!chunks.length) return false
      const focusSide: MergeSide = view.b.hasFocus ? 'right' : 'left'
      const cursor = editorFor(focusSide).state.selection.main.head
      const index = pickChunkIndex(chunks, focusSide, cursor)
      if (index < 0) return false
      // Cross-check with getChunks so a stale view.chunks cannot revert
      // a range the editors no longer agree on.
      const live = getChunks(view.a.state)?.chunks
      const chunk = (live && live.length === chunks.length ? live[index] : chunks[index])!
      const change = chunkRevertChange(
        view.a.state.doc.toString(),
        view.b.state.doc.toString(),
        chunk,
        direction,
      )
      editorFor(change.side).dispatch({
        changes: { from: change.from, to: change.to, insert: change.insert },
      })
      return true
    },
    goToChunk(delta) {
      const editor = view.b.hasFocus ? view.b : view.a
      editor.focus()
      if (delta > 0) goToNextChunk(editor)
      else goToPreviousChunk(editor)
    },
    destroy: () => view.destroy(),
  }
}
