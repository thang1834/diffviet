import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shouldCopyOnClick } from '../app/utils/copy-line.ts'

test('plain click without selection copies', () => {
  assert.equal(shouldCopyOnClick({ selectionText: '', downX: 10, downY: 10, upX: 10, upY: 10 }), true)
  assert.equal(shouldCopyOnClick({ selectionText: '  ', downX: 10, downY: 10, upX: 13, upY: 12 }), true)
})

test('drag selection does not copy', () => {
  // Pointer travelled far: the user dragged to select text.
  assert.equal(shouldCopyOnClick({ selectionText: '', downX: 10, downY: 10, upX: 120, upY: 10 }), false)
  // A live text selection blocks copy even for a still click.
  assert.equal(shouldCopyOnClick({ selectionText: 'aa', downX: 10, downY: 10, upX: 10, upY: 10 }), false)
})
