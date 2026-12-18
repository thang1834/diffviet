import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SAMPLES, sampleById, sampleXlsx, zipStored } from '../app/utils/samples.ts'
import { parseXlsx } from '../../../packages/format-core/src/office.ts'
import { readZip } from '../../../packages/format-core/src/zip.ts'

test('sample catalog has ten unique examples across both frames', () => {
  assert.equal(SAMPLES.length, 10)
  assert.equal(new Set(SAMPLES.map(s => s.id)).size, 10)
  assert.deepEqual(
    SAMPLES.map(s => s.id),
    ['hop-dong', 'code', 'json', 'csv', 'log', 'anh', 'excel', 'tai-lieu', 'thu-muc', 'ba-ban'],
  )
  for (const sample of SAMPLES) {
    assert.ok(sample.titleVi && sample.descVi && sample.slug, sample.id)
    if (sample.frame === 'text') assert.ok(sample.left && sample.right, sample.id)
  }
  assert.ok(sampleById('ba-ban')!.extra, 'multi-version sample has a third version')
  assert.equal(sampleById('khong-co'), undefined)
})

test('generated XLSX sample parses back with the real parser', async () => {
  const bytes = sampleXlsx([
    ['Tháng', 'Doanh thu'],
    ['Tháng 11', 120000000],
    ['Tháng 12', 138000000],
  ])
  const sheets = await parseXlsx(bytes)
  assert.equal(sheets.length, 1)
  assert.equal(sheets[0]!.name, 'Doanh thu')
  assert.deepEqual(sheets[0]!.table.headers, ['Tháng', 'Doanh thu'])
  assert.deepEqual(sheets[0]!.table.rows, [['Tháng 11', '120000000'], ['Tháng 12', '138000000']])
})

test('stored zip round-trips through the real zip reader', async () => {
  const bytes = zipStored({ 'a.txt': 'xin chào', 'b/c.txt': 'nội dung' })
  const entries = readZip(bytes)
  assert.deepEqual(entries.map(e => e.path), ['a.txt', 'b/c.txt'])
  assert.equal(new TextDecoder().decode(await entries[0]!.data()), 'xin chào')
})
