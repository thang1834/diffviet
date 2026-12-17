import assert from 'node:assert/strict'
import { test } from 'node:test'
import { merge3, resolveMerge } from '../src/index.ts'

test('merge3 identical inputs are clean and unchanged', () => {
  const result = merge3('a\nb\nc\n', 'a\nb\nc\n', 'a\nb\nc\n')
  assert.equal(result.hasConflicts, false)
  assert.deepEqual(result.conflicts, [])
  assert.equal(result.mergedText, 'a\nb\nc\n')
  assert.deepEqual(result.segments.map(s => s.type), ['clean'])
})

test('merge3 only ours edits', () => {
  const result = merge3('a\nb\nc', 'a\nB\nc', 'a\nb\nc')
  assert.equal(result.hasConflicts, false)
  assert.equal(result.mergedText, 'a\nB\nc')
})

test('merge3 only theirs edits', () => {
  const result = merge3('a\nb\nc', 'a\nb\nc', 'a\nb\nC\nd')
  assert.equal(result.hasConflicts, false)
  assert.equal(result.mergedText, 'a\nb\nC\nd')
})

test('merge3 both edit different regions separated by unchanged lines', () => {
  const base = 'một\nhai\nba\nbốn\nnăm'
  const result = merge3(base, 'MỘT\nhai\nba\nbốn\nnăm', 'một\nhai\nba\nbốn\nNĂM')
  assert.equal(result.hasConflicts, false)
  assert.equal(result.mergedText, 'MỘT\nhai\nba\nbốn\nNĂM')
})

test('merge3 both edit adjacent lines still merges cleanly', () => {
  const result = merge3('a\nb\nc', 'A\nb\nc', 'a\nB\nc')
  assert.equal(result.hasConflicts, false)
  assert.equal(result.mergedText, 'A\nB\nc')
})

test('merge3 interleaved disjoint edits around each other merge cleanly', () => {
  const result = merge3('a\nb\nc', 'A\nb\nC', 'a\nB\nc')
  assert.equal(result.hasConflicts, false)
  assert.equal(result.mergedText, 'A\nB\nC')
})

test('merge3 both make the same edit', () => {
  const result = merge3('a\nb\nc', 'a\nB\nc\nd', 'a\nB\nc\nd')
  assert.equal(result.hasConflicts, false)
  assert.equal(result.mergedText, 'a\nB\nc\nd')
  assert.ok(result.segments.some(s => s.type === 'clean' && s.source === 'both'))
})

test('merge3 same region edited differently conflicts with markers', () => {
  const result = merge3('a\nb\nc\n', 'a\nours\nc\n', 'a\ntheirs\nc\n')
  assert.equal(result.hasConflicts, true)
  assert.equal(result.conflicts.length, 1)
  assert.deepEqual(result.conflicts[0], {
    id: 0,
    baseStartLine: 2,
    baseLines: ['b'],
    oursLines: ['ours'],
    theirsLines: ['theirs'],
  })
  assert.equal(
    result.mergedText,
    'a\n<<<<<<< ours\nours\n=======\ntheirs\n>>>>>>> theirs\nc\n',
  )
  const segment = result.segments.find(s => s.type === 'conflict')
  assert.ok(segment && segment.type === 'conflict' && segment.conflictId === 0)
})

test('merge3 overlapping ranges of different sizes conflict over the union', () => {
  const result = merge3('a\nb\nc\nd', 'a\nB\nc\nd', 'x\ny\nz\nd')
  assert.equal(result.conflicts.length, 1)
  assert.deepEqual(result.conflicts[0]?.baseLines, ['a', 'b', 'c'])
  assert.deepEqual(result.conflicts[0]?.oursLines, ['a', 'B', 'c'])
  assert.deepEqual(result.conflicts[0]?.theirsLines, ['x', 'y', 'z'])
  assert.equal(result.conflicts[0]?.baseStartLine, 1)
})

test('merge3 multiple conflicts resolve independently', () => {
  const result = merge3('a\nx\nb\ny\nc', 'A1\nx\nB1\ny\nc', 'A2\nx\nB2\ny\nc')
  assert.equal(result.conflicts.length, 2)
  assert.deepEqual(result.conflicts.map(c => c.baseStartLine), [1, 3])
  assert.equal(resolveMerge(result, { 0: 'ours', 1: 'theirs' }), 'A1\nx\nB2\ny\nc')
  assert.equal(resolveMerge(result, { 0: 'theirs', 1: 'ours' }), 'A2\nx\nB1\ny\nc')
})

test('resolveMerge base and custom choices', () => {
  const result = merge3('a\nb\nc', 'a\nours\nc', 'a\ntheirs\nc')
  assert.equal(resolveMerge(result, { 0: 'base' }), 'a\nb\nc')
  assert.equal(resolveMerge(result, { 0: { customLines: ['gộp', 'cả hai'] } }), 'a\ngộp\ncả hai\nc')
  assert.equal(resolveMerge(result, { 0: { customText: 'dòng 1\r\ndòng 2\r\n' } }), 'a\ndòng 1\ndòng 2\nc')
  assert.equal(resolveMerge(result, { 0: { customLines: [] } }), 'a\nc')
  assert.equal(resolveMerge(result, { 0: { customText: '' } }), 'a\nc')
})

test('resolveMerge unresolved defaults to mergedText markers, partial keeps markers', () => {
  const result = merge3('a\nx\nb', 'A1\nx\nB1', 'A2\nx\nB2', { oursLabel: 'của tôi', theirsLabel: 'của bạn' })
  assert.equal(resolveMerge(result), result.mergedText)
  assert.match(result.mergedText, /<<<<<<< của tôi/)
  const partial = resolveMerge(result, { 0: 'ours' })
  assert.match(partial, /^A1\nx\n<<<<<<< của tôi\nB1\n=======\nB2\n>>>>>>> của bạn$/)
})

test('resolveMerge onUnresolved ours/theirs/base/throw', () => {
  const result = merge3('b', 'ours', 'theirs')
  assert.equal(resolveMerge(result, {}, { onUnresolved: 'ours' }), 'ours')
  assert.equal(resolveMerge(result, {}, { onUnresolved: 'theirs' }), 'theirs')
  assert.equal(resolveMerge(result, {}, { onUnresolved: 'base' }), 'b')
  assert.throws(() => resolveMerge(result, {}, { onUnresolved: 'throw' }), /chưa được chọn/)
})

test('resolveMerge rejects an invalid choice and ignores unknown ids', () => {
  const result = merge3('b', 'ours', 'theirs')
  assert.throws(
    () => resolveMerge(result, { 0: 'sideways' as never }),
    /không hợp lệ/,
  )
  assert.equal(resolveMerge(result, { 0: 'ours', 99: 'theirs' }), 'ours')
})

test('merge3 diff3 conflict style includes the base section', () => {
  const result = merge3('b\n', 'ours\n', 'theirs\n', { conflictStyle: 'diff3', baseLabel: 'gốc' })
  assert.equal(
    result.mergedText,
    '<<<<<<< ours\nours\n||||||| gốc\nb\n=======\ntheirs\n>>>>>>> theirs\n',
  )
  assert.equal(resolveMerge(result), result.mergedText)
})

test('merge3 both insert different lines at the same point conflicts', () => {
  const result = merge3('a\nc', 'a\nours\nc', 'a\ntheirs\nc')
  assert.equal(result.conflicts.length, 1)
  assert.deepEqual(result.conflicts[0]?.baseLines, [])
  assert.equal(result.conflicts[0]?.baseStartLine, 2)
  assert.equal(resolveMerge(result, { 0: 'theirs' }), 'a\ntheirs\nc')
  assert.equal(resolveMerge(result, { 0: 'base' }), 'a\nc')
})

test('merge3 both insert the same lines at the same point merges once', () => {
  const result = merge3('a\nc', 'a\nb\nc', 'a\nb\nc')
  assert.equal(result.hasConflicts, false)
  assert.equal(result.mergedText, 'a\nb\nc')
})

test('merge3 insertion next to the other side edit merges cleanly', () => {
  const before = merge3('a\nb', 'a\nx\nb', 'a\nB')
  assert.equal(before.hasConflicts, false)
  assert.equal(before.mergedText, 'a\nx\nB')
  const after = merge3('a\nb', 'A\nb', 'a\nb\ny')
  assert.equal(after.hasConflicts, false)
  assert.equal(after.mergedText, 'A\nb\ny')
})

test('merge3 insertion inside the other side replaced block conflicts', () => {
  const result = merge3('a\nb\nc', 'a\nx\nb\nc', 'A\nB\nC')
  assert.equal(result.conflicts.length, 1)
  assert.deepEqual(result.conflicts[0]?.baseLines, ['a', 'b', 'c'])
  assert.deepEqual(result.conflicts[0]?.oursLines, ['a', 'x', 'b', 'c'])
  assert.deepEqual(result.conflicts[0]?.theirsLines, ['A', 'B', 'C'])
})

test('merge3 delete versus modify conflicts, delete versus unchanged is clean', () => {
  const conflict = merge3('a\nb\nc', 'a\nc', 'a\nB\nc')
  assert.equal(conflict.conflicts.length, 1)
  assert.deepEqual(conflict.conflicts[0]?.oursLines, [])
  assert.deepEqual(conflict.conflicts[0]?.theirsLines, ['B'])
  assert.equal(resolveMerge(conflict, { 0: 'ours' }), 'a\nc')

  const clean = merge3('a\nb\nc', 'a\nc', 'a\nb\nC')
  assert.equal(clean.hasConflicts, false)
  assert.equal(clean.mergedText, 'a\nC')
})

test('merge3 both delete the same line, and delete different lines', () => {
  assert.equal(merge3('a\nb\nc', 'a\nc', 'a\nc').mergedText, 'a\nc')
  const different = merge3('a\nb\nc\nd', 'b\nc\nd', 'a\nb\nc')
  assert.equal(different.hasConflicts, false)
  assert.equal(different.mergedText, 'b\nc')
})

test('merge3 additions at start and end from one side each', () => {
  const result = merge3('b', 'a\nb', 'b\nc')
  assert.equal(result.hasConflicts, false)
  assert.equal(result.mergedText, 'a\nb\nc')
})

test('merge3 both append different lines at end conflicts at line count + 1', () => {
  const result = merge3('a\nb', 'a\nb\nours', 'a\nb\ntheirs')
  assert.equal(result.conflicts.length, 1)
  assert.equal(result.conflicts[0]?.baseStartLine, 3)
  assert.deepEqual(result.conflicts[0]?.baseLines, [])
})

test('merge3 empty base', () => {
  assert.equal(merge3('', '', '').mergedText, '')
  assert.deepEqual(merge3('', '', '').segments, [])
  assert.equal(merge3('', 'x\ny', '').mergedText, 'x\ny')
  assert.equal(merge3('', '', 'x\ny').mergedText, 'x\ny')
  assert.equal(merge3('', 'x', 'x').mergedText, 'x')
  const conflict = merge3('', 'ours', 'theirs')
  assert.equal(conflict.conflicts.length, 1)
  assert.equal(conflict.conflicts[0]?.baseStartLine, 1)
  assert.deepEqual(conflict.conflicts[0]?.baseLines, [])
  assert.equal(resolveMerge(conflict, { 0: 'ours' }), 'ours')
})

test('merge3 empty result when both delete everything or one deletes unchanged file', () => {
  assert.equal(merge3('a\nb\n', '', '').mergedText, '')
  assert.equal(merge3('a\nb\n', '', 'a\nb\n').mergedText, '')
  const conflict = merge3('a\nb', '', 'a\nB')
  assert.equal(conflict.hasConflicts, true)
  assert.equal(resolveMerge(conflict, { 0: 'ours' }), '')
})

test('merge3 preserves missing trailing newline', () => {
  const result = merge3('a\nb', 'A\nb', 'a\nb')
  assert.equal(result.trailingNewline, false)
  assert.equal(result.mergedText, 'A\nb')
  const conflict = merge3('b', 'ours', 'theirs')
  assert.equal(conflict.mergedText.endsWith('>>>>>>> theirs'), true)
  assert.equal(resolveMerge(conflict, { 0: 'ours' }), 'ours')
})

test('merge3 trailing newline added or removed by one side wins', () => {
  assert.equal(merge3('a\nb', 'a\nB', 'a\nb\n').mergedText, 'a\nB\n')
  assert.equal(merge3('a\nb\n', 'a\nb', 'a\nB\n').mergedText, 'a\nB')
  assert.equal(merge3('a\nb\n', 'a\nb', 'a\nb').mergedText, 'a\nb')
  assert.equal(merge3('a\nb', 'a\nb\n', 'a\nb\n').mergedText, 'a\nb\n')
})

test('merge3 CRLF base produces CRLF output including markers', () => {
  const clean = merge3('a\r\nb\r\nc\r\n', 'A\r\nb\r\nc\r\n', 'a\r\nb\r\nC\r\n')
  assert.equal(clean.lineEnding, '\r\n')
  assert.equal(clean.mergedText, 'A\r\nb\r\nC\r\n')

  const conflict = merge3('b\r\n', 'ours\r\n', 'theirs\r\n')
  assert.equal(
    conflict.mergedText,
    '<<<<<<< ours\r\nours\r\n=======\r\ntheirs\r\n>>>>>>> theirs\r\n',
  )
  assert.equal(resolveMerge(conflict, { 0: 'theirs' }), 'theirs\r\n')
  assert.doesNotMatch(conflict.mergedText.replace(/\r\n/g, ''), /\n/)
})

test('merge3 line-ending-only change on one side keeps base ending', () => {
  const result = merge3('a\nb\n', 'a\r\nb\r\n', 'a\nB\n')
  assert.equal(result.hasConflicts, false)
  assert.equal(result.lineEnding, '\n')
  assert.equal(result.mergedText, 'a\nB\n')
})

test('merge3 empty base takes line ending from ours', () => {
  const result = merge3('', 'x\r\ny\r\n', '')
  assert.equal(result.lineEnding, '\r\n')
  assert.equal(result.mergedText, 'x\r\ny\r\n')
})

test('merge3 explicit lineEnding option overrides detection', () => {
  const result = merge3('a\nb\n', 'A\nb\n', 'a\nb\n', { lineEnding: '\r\n' })
  assert.equal(result.mergedText, 'A\r\nb\r\n')
})

test('merge3 segments describe clean sources and conflict ids in order', () => {
  const result = merge3('a\nb\nc\nd\ne', 'A\nb\nc1\nd\ne', 'a\nb\nc2\nd\nE')
  assert.deepEqual(
    result.segments.map(s => (s.type === 'clean' ? `clean:${s.source}` : `conflict:${s.conflictId}`)),
    ['clean:ours', 'clean:unchanged', 'conflict:0', 'clean:unchanged', 'clean:theirs'],
  )
  assert.deepEqual(result.segments.map(s => s.id), [0, 1, 2, 3, 4])
  const oursSegment = result.segments[0]
  assert.ok(oursSegment?.type === 'clean' && oursSegment.lines[0] === 'A' && oursSegment.baseLines[0] === 'a')
})

test('resolveMerge accepts a bare segments array with render options', () => {
  const result = merge3('a\nb', 'a\nours', 'a\ntheirs')
  assert.equal(resolveMerge(result.segments, { 0: 'ours' }), 'a\nours')
  assert.equal(
    resolveMerge(result.segments, { 0: 'ours' }, { lineEnding: '\r\n', trailingNewline: true }),
    'a\r\nours\r\n',
  )
})

test('merge3 Vietnamese contract text with edits on both sides', () => {
  const base = 'Hợp đồng dịch vụ\nĐiều 1: phí 10 triệu\nĐiều 2: thời hạn 12 tháng\nKý tên'
  const ours = 'Hợp đồng dịch vụ\nĐiều 1: phí 12 triệu\nĐiều 2: thời hạn 12 tháng\nKý tên'
  const theirs = 'Hợp đồng dịch vụ\nĐiều 1: phí 10 triệu\nĐiều 2: thời hạn 24 tháng\nKý tên'
  const result = merge3(base, ours, theirs)
  assert.equal(result.hasConflicts, false)
  assert.equal(
    result.mergedText,
    'Hợp đồng dịch vụ\nĐiều 1: phí 12 triệu\nĐiều 2: thời hạn 24 tháng\nKý tên',
  )
})

test('merge3 blank lines are real lines', () => {
  const result = merge3('a\n\nb', 'a\n\n\nb', 'A\n\nb')
  assert.equal(result.hasConflicts, false)
  assert.equal(result.mergedText, 'A\n\n\nb')
  assert.equal(merge3('\n', '\n', 'x\n').mergedText, 'x\n')
})

test('merge3 large file with far-apart edits stays clean', () => {
  const baseLines = Array.from({ length: 2000 }, (_, i) => `line ${i}`)
  const oursLines = [...baseLines]
  oursLines[10] = 'ours edit'
  const theirsLines = [...baseLines]
  theirsLines[1990] = 'theirs edit'
  const result = merge3(baseLines.join('\n'), oursLines.join('\n'), theirsLines.join('\n'))
  assert.equal(result.hasConflicts, false)
  assert.match(result.mergedText, /ours edit/)
  assert.match(result.mergedText, /theirs edit/)
})
