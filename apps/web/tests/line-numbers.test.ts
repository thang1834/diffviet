import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gutterWidthCh, lineCount } from '../app/utils/line-numbers.ts'

test('lineCount follows textarea logical lines', () => {
  assert.equal(lineCount(''), 1)
  assert.equal(lineCount('a'), 1)
  assert.equal(lineCount('a\n'), 2)
  assert.equal(lineCount('a\nb\nc'), 3)
  assert.equal(lineCount('a\r\nb\r\nc'), 3)
  assert.equal(lineCount('\n\n\n'), 4)
})

test('gutter width grows with digit count', () => {
  assert.equal(gutterWidthCh(1), 3)
  assert.equal(gutterWidthCh(99), 3)
  assert.equal(gutterWidthCh(100), 4)
  assert.equal(gutterWidthCh(10000), 6)
})
