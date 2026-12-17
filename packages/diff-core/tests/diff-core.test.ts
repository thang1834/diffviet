import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyMerge,
  computeDiff,
  createStandaloneHtml,
  createUnifiedPatch,
  decodeShareFragment,
  encodeShareFragment,
  foldRows,
  normalizeForCompare,
  stripVietnameseDiacritics,
  validateCustomPatterns,
} from '../src/index.ts'

test('identical text has no hunks', () => {
  const result = computeDiff('a\nb\nc', 'a\nb\nc')
  assert.equal(result.stats.hunks, 0)
  assert.equal(result.stats.unchanged, 3)
})

test('added and removed lines', () => {
  const result = computeDiff('a\nb', 'a\nb\nc')
  assert.equal(result.stats.added, 1)
  assert.equal(computeDiff('a\nb\nc', 'a\nb').stats.removed, 1)
})

test('changed line pairs into one change row', () => {
  const result = computeDiff('phí 10 triệu', 'phí 12 triệu')
  assert.equal(result.stats.changed, 1)
  assert.equal(result.rows[0]?.type, 'change')
})

test('word granularity marks only changed words', () => {
  const result = computeDiff('phí 10 triệu đồng', 'phí 12 triệu đồng', { granularity: 'word' })
  const changed = result.rows[0]!.rightSegments.filter(s => s.changed).map(s => s.text).join('')
  assert.match(changed, /12/)
  assert.doesNotMatch(changed, /triệu/)
})

test('char granularity segments', () => {
  const result = computeDiff('abc', 'abd', { granularity: 'char' })
  assert.ok(result.rows[0]!.rightSegments.some(s => s.changed && s.text.includes('d')))
})

test('line granularity marks whole line', () => {
  const result = computeDiff('abc', 'abd', { granularity: 'line' })
  assert.deepEqual(result.rows[0]!.rightSegments, [{ text: 'abd', changed: true }])
})

test('ignore whitespace trim and all', () => {
  assert.equal(computeDiff('  a  ', 'a', { ignoreWhitespace: 'trim' }).stats.hunks, 0)
  assert.equal(computeDiff('a b c', 'abc', { ignoreWhitespace: 'all' }).stats.hunks, 0)
  assert.ok(computeDiff('a b', 'ab').stats.hunks > 0)
})

test('ignore case including Vietnamese Đ', () => {
  assert.equal(computeDiff('Đà Nẵng', 'đà nẵng', { ignoreCase: true }).stats.hunks, 0)
})

test('ignore blank lines', () => {
  assert.equal(computeDiff('a\n\n\nb', 'a\nb', { ignoreBlankLines: true }).stats.hunks, 0)
})

test('ignore Vietnamese diacritics', () => {
  assert.equal(
    computeDiff('hợp đồng dịch vụ', 'hop dong dich vu', { ignoreVietnameseDiacritics: true }).stats.hunks,
    0,
  )
  assert.equal(stripVietnameseDiacritics('Đường đời'), 'Duong doi')
})

test('NFC and NFD forms compare equal by default', () => {
  const nfc = 'tiếng Việt'.normalize('NFC')
  const nfd = 'tiếng Việt'.normalize('NFD')
  assert.notEqual(nfc, nfd)
  assert.equal(computeDiff(nfc, nfd).stats.hunks, 0)
})

test('custom ignore regex masks timestamps', () => {
  const result = computeDiff(
    '2026-12-17T08:00:01 INFO start',
    '2026-12-17T09:30:00 INFO start',
    { customIgnorePatterns: ['\\d{4}-\\d{2}-\\d{2}T[\\d:]+'] },
  )
  assert.equal(result.stats.hunks, 0)
})

test('validateCustomPatterns rejects dangerous and invalid patterns', () => {
  assert.equal(validateCustomPatterns(['(a+)+$']).valid, false)
  assert.equal(validateCustomPatterns(['[unclosed']).valid, false)
  assert.equal(validateCustomPatterns(['x'.repeat(201)]).valid, false)
  assert.equal(validateCustomPatterns(Array(21).fill('a')).valid, false)
  assert.equal(validateCustomPatterns(['\\d+']).valid, true)
})

test('normalizeForCompare applies options', () => {
  assert.equal(normalizeForCompare('  Hợp Đồng ', { ignoreVietnameseDiacritics: true, ignoreCase: true, ignoreWhitespace: 'trim' }), 'hop dong')
})

test('unified patch has git-style headers and hunks', () => {
  const patch = createUnifiedPatch('a\nb\nc\n', 'a\nB\nc\n', { leftName: 'a.txt', rightName: 'b.txt' })
  assert.match(patch, /--- a\.txt/)
  assert.match(patch, /\+\+\+ b\.txt/)
  assert.match(patch, /@@ -\d+,\d+ \+\d+,\d+ @@/)
  assert.match(patch, /-b/)
  assert.match(patch, /\+B/)
})

test('merge all right recreates right, all left recreates left', () => {
  const left = 'một\nhai\nba\n'
  const right = 'một\nHAI\nba\nbốn\n'
  const result = computeDiff(left, right)
  assert.equal(applyMerge(left, right, result, {}), right)
  const allLeft: Record<number, 'left' | 'right'> = {}
  for (const hunk of result.hunks) allLeft[hunk.id] = 'left'
  assert.equal(applyMerge(left, right, result, allLeft), left)
})

test('merge mixed decisions per hunk', () => {
  const left = 'a1\nx\nb1'
  const right = 'a2\nx\nb2'
  const result = computeDiff(left, right)
  assert.equal(result.hunks.length, 2)
  const merged = applyMerge(left, right, result, { 0: 'left', 1: 'right' })
  assert.equal(merged, 'a1\nx\nb2')
})

test('foldRows folds unchanged runs beyond context', () => {
  const left = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n')
  const right = left.replace('line 10', 'line TEN')
  const items = foldRows(computeDiff(left, right), 3)
  assert.ok(items.some(item => item.kind === 'fold'))
  const fold = items.find(item => item.kind === 'fold')
  assert.ok(fold && fold.kind === 'fold' && fold.count > 0)
})

test('share fragment roundtrip with Vietnamese text', async () => {
  const payload = { left: 'hợp đồng\nđiều 1', right: 'hợp đồng\nđiều 2', options: { ignoreCase: true } }
  const fragment = await encodeShareFragment(payload)
  assert.match(fragment, /^[gr]\./)
  assert.deepEqual(await decodeShareFragment(fragment), payload)
})

test('decodeShareFragment rejects garbage', async () => {
  await assert.rejects(() => decodeShareFragment('not-a-fragment'))
  await assert.rejects(() => decodeShareFragment('g.!!!'))
})

test('standalone HTML escapes user content', () => {
  const result = computeDiff('<script>alert(1)</script>', '<script>alert(2)</script>')
  const html = createStandaloneHtml(result, { title: '<b>x</b>' })
  assert.doesNotMatch(html, /<script>alert/)
  assert.match(html, /&lt;script&gt;/)
  assert.doesNotMatch(html, /<b>x<\/b>/)
})

test('stats and hunk positions', () => {
  const result = computeDiff('a\nb\nc\nd', 'a\nB\nc\nd\ne')
  assert.equal(result.stats.changed, 1)
  assert.equal(result.stats.added, 1)
  assert.equal(result.hunks.length, 2)
  assert.equal(result.hunks[0]?.leftStart, 2)
})

test('empty sides', () => {
  assert.equal(computeDiff('', 'x\ny').stats.added, 2)
  assert.equal(computeDiff('x\ny', '').stats.removed, 2)
  assert.equal(computeDiff('', '').rows.length, 0)
})

test('CRLF and LF compare equal', () => {
  assert.equal(computeDiff('a\r\nb\r\n', 'a\nb\n').stats.hunks, 0)
})

test('long line refine is capped with warning', () => {
  const left = 'x'.repeat(3000)
  const right = `${'x'.repeat(2999)}y`
  const result = computeDiff(left, right, { granularity: 'char' })
  assert.ok(result.warnings.length > 0)
})

test('moved block still produces sane rows', () => {
  const result = computeDiff('a\nb\nc\nd', 'c\nd\na\nb')
  assert.ok(result.rows.length >= 4)
  assert.equal(applyMerge('a\nb\nc\nd', 'c\nd\na\nb', result, {}), 'c\nd\na\nb')
})
