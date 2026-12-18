import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSpreadsheetDiff, columnLetter, visibleGrid } from '../app/utils/spreadsheet-diff.ts'

const sheet = (headers: string[], rows: string[][], formulas?: string[][]) => ({
  name: 'Đăng ký', table: { headers, rows }, formulas,
})
const opts = {
  valueMode: 'value' as const, granularity: 'smart' as const,
  matchColumnsByHeader: true, ignoreWhitespace: false, ignoreCase: false,
  hideUnchangedRows: false, hideUnchangedCols: false, keyColumn: '',
}

test('edited cells get addresses, added/removed rows get row cards', () => {
  const left = [sheet(['Mã', 'Lương'], [['NV01', '15000000'], ['NV02', '12000000'], ['NV03', '9000000']])]
  const right = [sheet(['Mã', 'Lương'], [['NV01', '16500000'], ['NV03', '9000000'], ['NV04', '11000000']])]
  const result = buildSpreadsheetDiff(left, right, { ...opts, keyColumn: 'Mã' })
  const edited = result.changes.find(c => c.type === 'edited')!
  assert.equal(edited.address, 'B2')
  assert.equal(edited.before, '15000000')
  assert.equal(edited.after, '16500000')
  assert.ok(result.changes.some(c => c.type === 'removed' && c.before.includes('NV02')))
  assert.ok(result.changes.some(c => c.type === 'added' && c.after.includes('NV04')))
  assert.deepEqual(result.stats, { edited: 1, added: 1, removed: 1 })
})

test('columns match by header even when reordered; formula mode compares formulas', () => {
  const left = [sheet(['Mã', 'Thưởng'], [['NV01', '1500000']], [['Mã', 'Thưởng'], ['', '=B2*10%']])]
  const right = [sheet(['Thưởng', 'Mã'], [['1500000', 'NV01']], [['Thưởng', 'Mã'], ['=B2*12%', '']])]
  const byValue = buildSpreadsheetDiff(left, right, opts)
  assert.equal(byValue.changes.length, 0)
  const byFormula = buildSpreadsheetDiff(left, right, { ...opts, valueMode: 'formula' })
  assert.equal(byFormula.changes.length, 1)
  assert.equal(byFormula.changes[0]!.before, '=B2*10%')
})

test('ignore case/whitespace and hide unchanged rows/cols', () => {
  const left = [sheet(['Mã', 'Tên', 'Ghi chú'], [['NV01', 'An ', 'x'], ['NV02', 'Bình', 'y']])]
  const right = [sheet(['Mã', 'Tên', 'Ghi chú'], [['NV01', 'an', 'x'], ['NV02', 'Bình', 'z']])]
  const result = buildSpreadsheetDiff(left, right, {
    ...opts, ignoreWhitespace: true, ignoreCase: true,
    hideUnchangedRows: true, hideUnchangedCols: true,
  })
  assert.equal(result.changes.length, 1)
  const view = visibleGrid(result.sheets[0]!, {
    ...opts, hideUnchangedRows: true, hideUnchangedCols: true,
  })
  assert.equal(view.rows.length, 2) // header + changed row
  assert.deepEqual(view.cols, [2])
  assert.equal(columnLetter(27), 'AB')
})
