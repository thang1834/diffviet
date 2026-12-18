import assert from 'node:assert/strict'
import test from 'node:test'
import { UndoHistory, appearanceCssVars, transformText } from '../app/utils/text-tools.ts'

test('transformText', () => {
  assert.equal(transformText('Xin Chào', 'lowercase'), 'xin chào')
  assert.equal(transformText('b\na\nc', 'sortLines'), 'a\nb\nc')
  assert.equal(transformText('a\nb\nc', 'joinLines'), 'a b c')
  assert.equal(transformText('  a   b  \n c ', 'trimWhitespace'), 'a b\nc')
})

test('appearanceCssVars', () => {
  assert.deepEqual(appearanceCssVars(null), {})
  const vars = appearanceCssVars({ removeLine: { color: '#111111', background: '#eeeeee', bold: true, strikethrough: true } })
  assert.equal(vars['--dv-remove-text'], '#111111')
  assert.equal(vars['--dv-remove-bg'], '#eeeeee')
  assert.equal(vars['--dv-remove-weight'], '700')
  assert.equal(vars['--dv-remove-decoration'], 'line-through')
})

test('UndoHistory undo/redo', () => {
  const h = new UndoHistory<string>()
  assert.equal(h.canUndo, false)
  h.push('a'); h.push('b')
  assert.equal(h.undo('c'), 'b')
  assert.equal(h.undo('b'), 'a')
  assert.equal(h.canRedo, true)
  assert.equal(h.redo('a'), 'b')
  h.push('x')
  assert.equal(h.canRedo, false)
})
