import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { diffStructuredText, parseYaml } from '../src/structured.ts'
import { parseCsv, diffTable, diffWorkbook } from '../src/table.ts'
import { parseXlsx, parseOds, parseXls, parseDocx, parsePptx } from '../src/office.ts'
import {
  parsePdf, diffPdfPrimitives, diffPdfPrimitivesByPage,
  pdfPrimitiveBounds, drawPdfPrimitives,
} from '../src/pdf.ts'
import type { PdfCanvasContext } from '../src/pdf.ts'
import { deflateSync } from 'node:zlib'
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

test('#32 PDF vector primitives: rect/line/color/text + primitive diff', async () => {
  // Self-generated minimal PDF; content stream optionally FlateDecode.
  const makePdf = (content: string, compress = false) => {
    const stream = compress ? deflateSync(Buffer.from(content, 'latin1')) : Buffer.from(content, 'latin1')
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      null, // content stream below
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ]
    let pdf = '%PDF-1.4\n'
    const chunks: Buffer[] = [Buffer.from(pdf, 'latin1')]
    objects.forEach((body, index) => {
      chunks.push(Buffer.from(`${index + 1} 0 obj\n`, 'latin1'))
      if (body === null) {
        chunks.push(Buffer.from(`<< /Length ${stream.length}${compress ? ' /Filter /FlateDecode' : ''} >>\nstream\n`, 'latin1'))
        chunks.push(stream)
        chunks.push(Buffer.from('\nendstream\n', 'latin1'))
      } else {
        chunks.push(Buffer.from(`${body}\n`, 'latin1'))
      }
      chunks.push(Buffer.from('endobj\n', 'latin1'))
    })
    chunks.push(Buffer.from('trailer << /Root 1 0 R >>\n%%EOF', 'latin1'))
    return new Uint8Array(Buffer.concat(chunks))
  }
  const leftContent = [
    '1 0 0 rg 10 20 100 50 re f',          // red filled rect
    '0 0 1 RG 2 w 0 0 m 200 100 l S',      // blue stroked line, width 2
    '0 g BT /F1 12 Tf 72 700 Td (Hello) Tj ET',
    '0.5 g 300 300 m 350 300 l 350 350 l h f', // gray closed path
  ].join('\n')
  const rightContent = [
    '1 0 0 rg 10 20 100 50 re f',          // same rect
    '0 1 0 RG 2 w 0 0 m 200 100 l S',      // line now green
    '0 g BT /F1 12 Tf 72 700 Td (Hello) Tj ET',
    '0 g BT /F1 12 Tf 72 680 Td [(Wor) -200 (ld)] TJ ET', // extra text
  ].join('\n')

  const left = await parsePdf(makePdf(leftContent))
  const right = await parsePdf(makePdf(rightContent, true)) // flate variant
  assert.equal(left.primitivesTruncated, false)
  const rect = left.primitives.find(p => p.kind === 'rect')
  assert.deepEqual(rect, {
    kind: 'rect', page: 1, x: 10, y: 20, width: 100, height: 50,
    fill: [1, 0, 0], stroke: null, lineWidth: 1,
  })
  const line = left.primitives.find(p => p.kind === 'line')
  assert.deepEqual(line, {
    kind: 'line', page: 1, x1: 0, y1: 0, x2: 200, y2: 100,
    stroke: [0, 0, 1], lineWidth: 2,
  })
  const text = left.primitives.find(p => p.kind === 'text')
  assert.deepEqual(text, {
    kind: 'text', page: 1, x: 72, y: 700, text: 'Hello', fontSize: 12, fill: [0, 0, 0],
  })
  const path = left.primitives.find(p => p.kind === 'path')
  assert.equal(path?.kind === 'path' && path.closed, true)
  assert.deepEqual(path?.kind === 'path' ? path.fill : null, [0.5, 0.5, 0.5])

  const diff = diffPdfPrimitives(left.primitives, right.primitives)
  assert.equal(diff.identical, false)
  assert.equal(diff.unchanged, 2) // rect + Hello text
  assert.ok(diff.removed.some(p => p.kind === 'line')) // blue line gone
  assert.ok(diff.removed.some(p => p.kind === 'path')) // gray path gone
  assert.ok(diff.added.some(p => p.kind === 'line' && p.stroke?.[1] === 1)) // green line
  assert.ok(diff.added.some(p => p.kind === 'text' && p.text === 'Wor ld'))
  const same = diffPdfPrimitives(left.primitives, left.primitives)
  assert.equal(same.identical, true)
  assert.equal(same.unchanged, left.primitives.length)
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

test('#32 vector fixture: Bézier/clip/transform/color/dash/text + page size', async () => {
  // Self-generated fixtures (scripts/make-vector-fixtures.mjs).
  const left = await parsePdf(fixture('vector-left.pdf'))
  assert.equal(left.pages.length, 2)
  assert.deepEqual(
    left.pages.map(p => [p.width, p.height]),
    [[612, 792], [612, 792]],
  )
  const page1 = left.primitives.filter(p => p.page === 1)
  assert.equal(page1.length, 8)

  // Clipping: blue rect painted under W n clip; later primitives are
  // outside q/Q so they carry no clip.
  const clipped = page1.find(p => p.kind === 'rect' && p.fill?.[2] === 1)
  assert.equal(clipped?.clip?.rule, 'nonzero')
  assert.equal(clipped?.clip?.segments.length, 5)
  assert.equal(page1.filter(p => p.clip).length, 1)

  // Dashed colored line, dash reset afterwards.
  const line = page1.find(p => p.kind === 'line')
  assert.deepEqual(line?.kind === 'line' ? line.stroke : null, [0, 0, 1])
  assert.deepEqual(line?.dash, [6, 3])
  assert.equal(page1.filter(p => p.dash).length, 1)

  // Cubic Bézier keeps both control points (c), v reuses current point
  // as c1, y reuses the end point as c2.
  const curves = page1.filter(p => p.kind === 'path')
  assert.equal(curves.length, 3)
  const seg = (i: number) => {
    const path = curves[i]
    return path?.kind === 'path' ? path.segments[1] : undefined
  }
  assert.deepEqual(seg(0), {
    type: 'curve', c1: { x: 150, y: 560 }, c2: { x: 250, y: 560 }, to: { x: 300, y: 500 },
  })
  assert.deepEqual(seg(1), {
    type: 'curve', c1: { x: 100, y: 600 }, c2: { x: 150, y: 650 }, to: { x: 200, y: 600 },
  })
  assert.deepEqual(seg(2), {
    type: 'curve', c1: { x: 150, y: 700 }, c2: { x: 200, y: 650 }, to: { x: 200, y: 650 },
  })
  // Gray stroke (G) and CMYK black stroke (K) both land as RGB triples.
  assert.deepEqual(curves[1]?.kind === 'path' ? curves[1].stroke : null, [0.5, 0.5, 0.5])
  assert.deepEqual(curves[2]?.kind === 'path' ? curves[2].stroke : null, [0, 0, 0])

  // CTM transform: 2x scale + translate applied to the rect.
  const transformed = page1.filter(p => p.kind === 'rect')
    .find(p => p.kind === 'rect' && p.x === 100 && p.y === 100)
  assert.deepEqual(
    transformed?.kind === 'rect' ? [transformed.width, transformed.height] : null,
    [100, 50],
  )

  const bounds = pdfPrimitiveBounds(page1)
  assert.deepEqual(bounds, { minX: 0, minY: 0, maxX: 450, maxY: 712 })
  assert.equal(pdfPrimitiveBounds([]), null)
})

test('#32 per-page primitive diff on vector fixtures', async () => {
  const left = await parsePdf(fixture('vector-left.pdf'))
  const right = await parsePdf(fixture('vector-right.pdf'))
  const byPage = diffPdfPrimitivesByPage(left.primitives, right.primitives)
  assert.equal(byPage.length, 2)
  // Page 1: line color + Bézier control points changed.
  assert.deepEqual(
    byPage.map(d => [d.page, d.unchanged, d.added.length, d.removed.length]),
    [[1, 6, 2, 2], [2, 2, 1, 0]],
  )
  assert.ok(byPage[0]!.added.some(p => p.kind === 'line' && p.stroke?.[1] === 1))
  assert.ok(byPage[0]!.added.some(p => p.kind === 'path'))
  // Page 2: one extra text line.
  assert.ok(byPage[1]!.added.some(p => p.kind === 'text' && p.text === 'Dong moi'))
  assert.equal(byPage[1]!.identical, false)
  const same = diffPdfPrimitivesByPage(left.primitives, left.primitives)
  assert.ok(same.every(d => d.identical))
})

test('#32 canvas render from primitives: clip, Bézier, Y-flip, text', async () => {
  const left = await parsePdf(fixture('vector-left.pdf'))
  const calls: string[] = []
  const ctx: PdfCanvasContext = {
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    beginPath: () => calls.push('beginPath'),
    moveTo: (x, y) => calls.push(`moveTo ${x} ${y}`),
    lineTo: (x, y) => calls.push(`lineTo ${x} ${y}`),
    bezierCurveTo: (...a) => calls.push(`bezier ${a.join(' ')}`),
    closePath: () => calls.push('closePath'),
    rect: (...a) => calls.push(`rect ${a.join(' ')}`),
    clip: rule => calls.push(`clip ${rule}`),
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    fillText: (text, x, y) => calls.push(`text ${text} ${x} ${y}`),
    setLineDash: dash => calls.push(`dash ${dash.join(',')}`),
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textBaseline: '',
  }
  // 612x792 page into a 612x792 box: scale 1, y flipped (700 -> 92).
  drawPdfPrimitives(ctx, left.primitives.filter(p => p.page === 1), {
    pageWidth: 612, pageHeight: 792, width: 612, height: 792, background: '#fff',
  })
  assert.ok(calls.includes('clip nonzero'))
  assert.ok(calls.includes('bezier 150 232 250 232 300 292')) // 792-560, 792-500
  assert.ok(calls.includes('text Hello vector 72 92'))
  assert.ok(calls.includes('dash 6,3'))
  assert.ok(calls.filter(c => c === 'save').length === calls.filter(c => c === 'restore').length)
})
