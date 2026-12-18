import assert from 'node:assert/strict'
import { test } from 'node:test'
import { highlightConflict } from '../app/utils/conflict-highlight.ts'
import type { ConflictLine } from '../app/utils/conflict-highlight.ts'

function changedText(line: ConflictLine): string {
  return line.segments.filter(segment => segment.changed).map(segment => segment.text).join('')
}

test('sample conflict: changed words marked per side, base unions both', () => {
  const { base, ours, theirs } = highlightConflict(
    'Báo cáo tháng 11\nDoanh thu 120 triệu.\nChi phí 45 triệu.',
    'Báo cáo tháng 12\nDoanh thu 138 triệu.\nChi phí 45 triệu.',
    'Báo cáo tháng 11\nDoanh thu 125 triệu.\nChi phí 40 triệu.',
  )
  assert.deepEqual(ours.map(line => line.kind), ['change', 'change', 'equal'])
  assert.match(changedText(ours[0]!), /12/)
  assert.match(changedText(ours[1]!), /138/)
  assert.deepEqual(theirs.map(line => line.kind), ['equal', 'change', 'change'])
  assert.match(changedText(theirs[1]!), /125/)
  assert.match(changedText(theirs[2]!), /40/)
  // Base: line 1 changed by ours, line 2 by both, line 3 by theirs.
  assert.deepEqual(base.map(line => line.kind), ['change', 'change', 'change'])
  assert.match(changedText(base[0]!), /11/)
  assert.match(changedText(base[1]!), /120/)
  assert.match(changedText(base[2]!), /45/)
})

test('base union marks ranges changed by either side only', () => {
  const { base } = highlightConflict('x 1 y 2', 'x 9 y 2', 'x 1 y 8')
  assert.equal(base[0]!.kind, 'change')
  assert.match(changedText(base[0]!), /1/)
  assert.match(changedText(base[0]!), /2/)
})

test('pure add and pure remove lines are distinct', () => {
  const { base, ours, theirs } = highlightConflict('a\nb', 'a\nb\nc', 'a')
  assert.deepEqual(ours.map(line => line.kind), ['equal', 'equal', 'add'])
  assert.equal(changedText(ours[2]!), 'c')
  // Deleted line stays as a remove placeholder with the base text.
  assert.deepEqual(theirs.map(line => line.kind), ['equal', 'remove'])
  assert.equal(changedText(theirs[1]!), 'b')
  assert.deepEqual(base.map(line => line.kind), ['equal', 'remove'])
})

test('empty base: every side line is an addition', () => {
  const { base, ours, theirs } = highlightConflict('', 'mới', 'khác')
  assert.deepEqual(base, [])
  assert.deepEqual(ours.map(line => line.kind), ['add'])
  assert.deepEqual(theirs.map(line => line.kind), ['add'])
})

test('identical sides stay equal with no changed segments', () => {
  const { base, ours, theirs } = highlightConflict('a\nb', 'a\nb', 'a\nb')
  for (const lines of [base, ours, theirs]) {
    assert.deepEqual(lines.map(line => line.kind), ['equal', 'equal'])
    assert.equal(lines.map(changedText).join(''), '')
  }
})
