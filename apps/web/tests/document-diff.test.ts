import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildDocumentDiff, isHeadingLine, redlineTokens } from '../app/utils/document-diff.ts'

const page = (label: string, lines: string[]) => ({ label, lines: lines.map(text => ({ text })) })
const opts = { granularity: 'smart' as const, ignoreWhitespace: false, ignoreCase: false }

test('changes carry page, type and before/after fragments', () => {
  const result = buildDocumentDiff(
    [page('Trang 1', ['Phí dịch vụ 120 triệu đồng.', 'Thời hạn 12 tháng.', 'Điều khoản cũ bị bỏ.']),
     page('Trang 2', ['Thanh toán trong 15 ngày.'])],
    [page('Trang 1', ['Phí dịch vụ 138 triệu đồng.', 'Thời hạn 24 tháng.', 'Điều khoản bảo mật mới.']),
     page('Trang 2', ['Thanh toán trong 30 ngày.', 'Phụ lục bổ sung.'])],
    opts,
  )
  assert.equal(result.pages.length, 2)
  const replaced = result.changes.filter(c => c.type === 'replaced')
  assert.ok(replaced.some(c => c.page === 1 && c.before.includes('120') && c.after.includes('138')))
  assert.ok(replaced.some(c => c.page === 2 && c.before.includes('15') && c.after.includes('30')))
  assert.ok(result.changes.some(c => c.type === 'added' && c.after.includes('Phụ lục')))
  assert.ok(result.changes.every((c, i) => c.id === i))
  assert.equal(result.stats.added + result.stats.removed + result.stats.replaced, result.changes.length)
})

test('ignore whitespace/case suppresses cosmetic changes', () => {
  const left = [page('Trang 1', ['Hợp đồng  DỊCH VỤ'])]
  const right = [page('Trang 1', ['Hợp đồng dịch vụ'])]
  assert.ok(buildDocumentDiff(left, right, opts).changes.length > 0)
  assert.equal(
    buildDocumentDiff(left, right, { granularity: 'word', ignoreWhitespace: true, ignoreCase: true }).changes.length,
    0,
  )
})

test('redline interleaves removed and added fragments', () => {
  const result = buildDocumentDiff(
    [page('Trang 1', ['Phí là 120 triệu mỗi năm.'])],
    [page('Trang 1', ['Phí là 138 triệu mỗi năm.'])],
    opts,
  )
  const row = result.pages[0]!.rows.find(r => r.type === 'change')!
  const tokens = redlineTokens(row)
  assert.ok(tokens.some(t => t.type === 'removed' && t.text.includes('120')))
  assert.ok(tokens.some(t => t.type === 'added' && t.text.includes('138')))
  const removedAt = tokens.findIndex(t => t.type === 'removed')
  const addedAt = tokens.findIndex(t => t.type === 'added')
  assert.ok(addedAt > removedAt)
})

test('heading heuristic covers Vietnamese clauses and caps lines', () => {
  assert.equal(isHeadingLine(null, 'Điều 5. Phí dịch vụ'), true)
  assert.equal(isHeadingLine(null, 'HỢP ĐỒNG DỊCH VỤ'), true)
  assert.equal(isHeadingLine({ text: 'x', kind: 'heading' }, 'x'), true)
  assert.equal(isHeadingLine(null, 'Bên A thanh toán cho Bên B theo từng đợt nghiệm thu.'), false)
})
