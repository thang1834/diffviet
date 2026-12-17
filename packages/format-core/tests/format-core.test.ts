import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { diffStructuredText, parseYaml } from '../src/structured.ts'
import { parseCsv, diffTable, diffWorkbook } from '../src/table.ts'
import { parseXlsx, parseOds, parseXls, parseDocx, parsePptx } from '../src/office.ts'
import { parsePdf } from '../src/pdf.ts'
import { diffImages, parseExif, diffExif } from '../src/image.ts'
import { entriesFromZip, diffEntries, hashBytes } from '../src/archive.ts'
import { decodeText, assessTextSize, normalizeLineEndings } from '../src/encoding.ts'
import { detectFormat } from '../src/detect.ts'
import { createHtmlReport, createPdfFromJpegs, reportToPlainLines } from '../src/report.ts'

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)))

test('#27 JSON semantic diff ignores key order, reports paths', () => {
  const result = diffStructuredText('json',
    '{"name":"DiffViet","price":10,"tags":["a"]}',
    '{"price":12,"name":"DiffViet","tags":["a","b"],"extra":true}')
  assert.equal(result.stats.changed, 1)
  assert.equal(result.stats.added, 2)
  assert.ok(result.changes.some(c => c.path === '$.price' && c.left === 10 && c.right === 12))
  assert.ok(result.changes.some(c => c.path === '$.tags[1]'))
  const same = diffStructuredText('json', '{"a":1,"b":2}', '{"b":2,"a":1}')
  assert.equal(same.changes.length, 0)
})

test('#28 YAML subset parse + semantic diff', () => {
  const value = parseYaml('name: DiffViet\nserver:\n  port: 8080\n  hosts:\n    - a.example\n    - b.example\ndebug: true\n')
  assert.deepEqual(value, {
    name: 'DiffViet',
    server: { port: 8080, hosts: ['a.example', 'b.example'] },
    debug: true,
  })
  const result = diffStructuredText('yaml', 'a: 1\nb:\n  c: x\n', 'b:\n  c: y\na: 1\n')
  assert.equal(result.stats.changed, 1)
  assert.equal(result.changes[0]?.path, '$.b.c')
  assert.throws(() => parseYaml('a: &anchor 1\nb: *anchor\n'), /anchor/)
})

test('#28 XML semantic diff by node path, attributes included', () => {
  const result = diffStructuredText('xml',
    '<root><item id="1">một</item><item id="2">hai</item></root>',
    '<root><item id="1">một</item><item id="2">hai sửa</item><item id="3">ba</item></root>')
  assert.ok(result.stats.changed >= 1)
  assert.ok(result.stats.added >= 1)
})

test('#29 CSV parse quoted fields + row-key diff', () => {
  const left = parseCsv('ma,ten,gia\nA01,"Áo, thun",150000\nA02,Quần,350000\n')
  assert.equal(left.rows[0]?.[1], 'Áo, thun')
  const right = parseCsv('ma,ten,gia\nA01,"Áo, thun",165000\nA03,Mũ,90000\n')
  const diff = diffTable(left, right, 'ma')
  assert.deepEqual(diff.stats, { added: 1, removed: 1, changed: 1, unchanged: 0 })
  assert.equal(diff.changes.find(c => c.type === 'changed')?.cells[0]?.column, 'gia')
  const tsv = parseCsv('a\tb\n1\t2\n')
  assert.deepEqual(tsv.headers, ['a', 'b'])
})

test('#30 XLSX sheets/cells client-side', async () => {
  const left = await parseXlsx(fixture('sample-left.xlsx'))
  const right = await parseXlsx(fixture('sample-right.xlsx'))
  assert.deepEqual(left.map(s => s.name), ['SanPham', 'Kho'])
  const diff = diffWorkbook(left, right, 'ma')
  assert.equal(diff.stats.changed, 2)
  assert.equal(diff.stats.added, 1)
})

test('#30 ODS sheets/cells client-side', async () => {
  const left = await parseOds(fixture('sample-left.ods'))
  assert.equal(left[0]?.table.headers[0], 'ma')
  assert.ok(left[0]?.table.rows.some(row => row.includes('Áo thun')))
})

test('#30 legacy XLS (OLE2/BIFF8) sheets/cells', () => {
  const left = parseXls(fixture('sample-left.xls'))
  const right = parseXls(fixture('sample-right.xls'))
  assert.ok(left.length >= 1)
  const allText = left.flatMap(s => [s.table.headers, ...s.table.rows]).flat().join(' ')
  assert.match(allText, /A01/)
  const diff = diffWorkbook(left, right, 'ma')
  assert.ok(diff.stats.changed + diff.stats.added >= 1)
})

test('#31 PDF text per page client-side', async () => {
  const left = await parsePdf(fixture('sample-left.pdf'))
  const right = await parsePdf(fixture('sample-right.pdf'))
  assert.ok(left.pages.length >= 1)
  const leftText = left.pages.map(p => p.text).join('\n')
  const rightText = right.pages.map(p => p.text).join('\n')
  assert.match(leftText, /12/)
  assert.match(rightText, /24/)
})

test('#33 DOCX blocks, heading/bold/table', async () => {
  const left = await parseDocx(fixture('sample-left.docx'))
  const right = await parseDocx(fixture('sample-right.docx'))
  assert.equal(left.blocks[0]?.kind, 'heading')
  assert.ok(left.lines.some(line => line.includes('12 tháng')))
  assert.ok(right.lines.some(line => line.includes('24 tháng')))
  assert.ok(right.blocks.some(block => block.kind === 'table-row' && block.text.includes('14')))
  assert.ok(right.blocks.some(block => block.bold))
})

test('#34 PPTX text per slide', async () => {
  const left = await parsePptx(fixture('sample-left.pptx'))
  const right = await parsePptx(fixture('sample-right.pptx'))
  assert.equal(left.slides.length, 2)
  assert.equal(right.slides.length, 3)
  assert.match(right.slides[0]!.lines.join(' '), /138/)
})

test('#35/#36 pixel diff, percent, clusters, padding', () => {
  const make = (boxX: number, width = 20, height = 20) => {
    const data = new Uint8ClampedArray(width * height * 4).fill(255)
    for (let y = 5; y < 15; y++) {
      for (let x = boxX; x < boxX + 10; x++) {
        const i = (y * width + x) * 4
        data.set([30, 120, 200, 255], i)
      }
    }
    return { width, height, data }
  }
  const same = diffImages(make(2), make(2))
  assert.equal(same.diffPixels, 0)
  const moved = diffImages(make(2), make(6))
  assert.ok(moved.diffPixels > 0)
  assert.ok(moved.percentDifferent > 0 && moved.percentDifferent < 100)
  assert.ok(moved.clusters.length >= 1)
  const padded = diffImages(make(2, 20, 20), make(2, 24, 18))
  assert.equal(padded.width, 24)
  assert.equal(padded.height, 20)
})

test('#36 EXIF parse + diff', () => {
  const left = parseExif(fixture('sample-left.jpg'))
  const right = parseExif(fixture('sample-right.jpg'))
  assert.equal(left.Make, 'DiffViet')
  const changes = diffExif(left, right)
  assert.ok(changes.some(c => c.key === 'Model'))
})

test('#37 ZIP tree diff with hashes', async () => {
  const left = await entriesFromZip(fixture('sample-left.zip'))
  const right = await entriesFromZip(fixture('sample-right.zip'))
  const diff = diffEntries(left, right)
  assert.deepEqual(diff.stats, { added: 1, removed: 1, changed: 1, unchanged: 1 })
  assert.equal((await hashBytes(new TextEncoder().encode('abc'))).length, 64)
})

test('#38 encoding detection UTF-16 / Windows-1258 / CRLF', () => {
  const utf16 = new Uint8Array([0xff, 0xfe, ...new TextEncoder().encode('')])
  const body = Buffer.from('Xin chào\r\nViệt Nam\r\n', 'utf16le')
  const decoded16 = decodeText(new Uint8Array([...utf16, ...body]))
  assert.equal(decoded16.encoding, 'utf-16le')
  assert.match(decoded16.text, /Xin chào/)
  assert.equal(decoded16.lineEndings.dominant, 'CRLF')
  // "tiếng Việt" in Windows-1258 bytes (invalid UTF-8 sequence).
  const win1258 = new Uint8Array([0x74, 0x69, 0xea, 0xbf, 0x6e, 0x67, 0x20, 0x56, 0x69, 0xd6, 0x74])
  const decoded1258 = decodeText(win1258)
  assert.equal(decoded1258.encoding, 'windows-1258')
  assert.equal(normalizeLineEndings('a\r\nb\rc'), 'a\nb\nc')
})

test('#39 large-file tiers', () => {
  assert.equal(assessTextSize(1024, 10).tier, 'full')
  assert.equal(assessTextSize(5 * 1024 * 1024, 10).tier, 'reduced')
  assert.equal(assessTextSize(15 * 1024 * 1024, 10).tier, 'line-only')
  assert.equal(assessTextSize(60 * 1024 * 1024, 10).tier, 'reject')
})

test('format detection by magic bytes', () => {
  assert.equal(detectFormat('a.pdf', fixture('sample-left.pdf')).kind, 'pdf')
  assert.equal(detectFormat('a.bin', fixture('sample-left.docx')).kind, 'docx')
  assert.equal(detectFormat('a.bin', fixture('sample-left.xlsx')).kind, 'spreadsheet')
  assert.equal(detectFormat('a.png', fixture('sample-left.png')).kind, 'image')
  assert.equal(detectFormat('a.zip', fixture('sample-left.zip')).kind, 'archive')
  assert.equal(detectFormat('a.json').kind, 'json')
})

test('#40 HTML report escapes + PDF builder structure', () => {
  const report = {
    title: 'DiffViet <test>',
    leftName: 'a.txt',
    rightName: 'b.txt',
    summary: '+1 / -1',
    sections: [{ heading: 'Trang 1', lines: [{ type: 'added' as const, text: '<script>x</script>' }] }],
  }
  const html = createHtmlReport(report)
  assert.doesNotMatch(html, /<script>x/)
  assert.match(html, /&lt;script&gt;/)
  assert.ok(reportToPlainLines(report).some(line => line.includes('Trang 1')))
  const jpeg = fixture('sample-left.jpg')
  const pdf = createPdfFromJpegs([{ jpeg, width: 40, height: 30 }])
  const text = new TextDecoder('latin1').decode(pdf)
  assert.match(text, /^%PDF-1\.4/)
  assert.match(text, /\/DCTDecode/)
  assert.match(text, /%%EOF$/)
})
