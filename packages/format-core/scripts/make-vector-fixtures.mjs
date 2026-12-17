// Generate the self-made vector PDF fixtures for #32
// (fixtures/vector-left.pdf / vector-right.pdf). Deterministic bytes:
// fixed object layout, no timestamps. Run: node scripts/make-vector-fixtures.mjs
// The pair exercises Bézier curves (c/v/y), clipping (W n inside q/Q),
// CTM transform (cm), gray/RGB/CMYK color, dash, positioned text and a
// second page; right differs by curve control points, one color and an
// extra text line so per-page primitive diff has known counts.
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

function buildPdf(pages) {
  // Objects: 1 catalog, 2 pages, 3 font, then per page: page + content.
  const objects = []
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')
  objects.push('<< /Type /Catalog /Pages 2 0 R >>')
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`)
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  pages.forEach((content, i) => {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + i * 2} 0 R `
      + '/Resources << /Font << /F1 3 0 R >> >> >>',
    )
    objects.push({ stream: content })
  })
  let out = '%PDF-1.4\n'
  const offsets = []
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'))
    if (typeof body === 'string') {
      out += `${i + 1} 0 obj\n${body}\nendobj\n`
    } else {
      out += `${i + 1} 0 obj\n<< /Length ${Buffer.byteLength(body.stream, 'latin1')} >>\nstream\n${body.stream}\nendstream\nendobj\n`
    }
  })
  const xrefAt = Buffer.byteLength(out, 'latin1')
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`
  out += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

const page1 = (curve, lineColor) => [
  '1 0 0 rg 10 20 100 50 re f', // red rect (same both sides)
  'q 0 0 300 400 re W n', // clip to lower-left quadrant…
  '0 0 1 rg 50 50 400 400 re f', // …blue rect painted under clip
  'Q', // clip restored
  `${lineColor} RG 2 w [6 3] 0 d 0 0 m 200 100 l S [] 0 d`, // dashed line, dash reset
  `0 g 2 w 100 500 m ${curve} c S`, // cubic Bézier
  '0.5 G 100 600 m 150 650 200 600 v S', // v curve
  '0 0 0 1 K 100 650 m 150 700 200 650 y S', // y curve, CMYK black
  'q 2 0 0 2 100 100 cm 1 0 0 rg 0 0 50 25 re f Q', // transformed rect
  '0 g BT /F1 12 Tf 72 700 Td (Hello vector) Tj ET',
].join('\n')

const left = buildPdf([
  page1('150 560 250 560 300 500', '0 0 1'),
  '0 g BT /F1 12 Tf 72 700 Td (Trang hai) Tj ET\n1 0 0 rg 10 10 80 40 re f',
])
const right = buildPdf([
  page1('150 590 250 590 300 500', '0 1 0'), // curve + line color changed
  '0 g BT /F1 12 Tf 72 700 Td (Trang hai) Tj ET\n1 0 0 rg 10 10 80 40 re f\n'
  + '0 g BT /F1 12 Tf 72 660 Td (Dong moi) Tj ET', // extra text page 2
])

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures')
writeFileSync(join(dir, 'vector-left.pdf'), left)
writeFileSync(join(dir, 'vector-right.pdf'), right)
console.log(`vector-left.pdf ${left.length} B, vector-right.pdf ${right.length} B`)
