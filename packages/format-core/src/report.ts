// Self-contained HTML + client-generated PDF reports (feature #40).
export interface ReportSection {
  heading: string
  lines: { type: 'added' | 'removed' | 'changed' | 'info', text: string }[]
}

export interface ReportData {
  title: string
  leftName: string
  rightName: string
  summary: string
  sections: ReportSection[]
  generatedAt?: Date
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export function createHtmlReport(report: ReportData): string {
  const when = (report.generatedAt ?? new Date()).toLocaleString('vi-VN')
  const sections = report.sections.map(section => `
<h2>${escapeHtml(section.heading)}</h2>
<table>${section.lines.map(line => {
    const sign = line.type === 'added' ? '+' : line.type === 'removed' ? '−' : line.type === 'changed' ? '~' : '·'
    return `<tr class="${line.type}"><td class="sign">${sign}</td><td>${escapeHtml(line.text)}</td></tr>`
  }).join('')}</table>`).join('\n')
  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(report.title)}</title>
<style>
body{font-family:system-ui,sans-serif;margin:2rem;color:#111;max-width:1100px}
table{border-collapse:collapse;width:100%;font-family:ui-monospace,monospace;font-size:13px;margin-bottom:1.5rem}
td{border:1px solid #ddd;padding:3px 8px;white-space:pre-wrap;word-break:break-all;vertical-align:top}
td.sign{width:2rem;text-align:center}
tr.added td{background:#dcfce7}tr.removed td{background:#fee2e2}tr.changed td{background:#fef9c3}
</style></head><body>
<h1>${escapeHtml(report.title)}</h1>
<p>${escapeHtml(report.leftName)} ↔ ${escapeHtml(report.rightName)} · ${escapeHtml(report.summary)}<br>
Xuất từ DiffViet lúc ${escapeHtml(when)} — xử lý tại trình duyệt, báo cáo này không qua máy chủ.</p>
${sections}
</body></html>`
}

export function reportToPlainLines(report: ReportData): string[] {
  const lines = [
    report.title,
    `${report.leftName} ↔ ${report.rightName}`,
    report.summary,
    '',
  ]
  for (const section of report.sections) {
    lines.push(section.heading)
    for (const line of section.lines) {
      const sign = line.type === 'added' ? '+' : line.type === 'removed' ? '-' : line.type === 'changed' ? '~' : ' '
      lines.push(`${sign} ${line.text}`)
    }
    lines.push('')
  }
  return lines
}

/**
 * Build a minimal multi-page PDF embedding JPEG page renders.
 * The UI renders report text to canvas (system font, full Vietnamese)
 * and passes JPEG bytes here — no server, no font embedding needed.
 */
export function createPdfFromJpegs(
  pages: { jpeg: Uint8Array, width: number, height: number }[],
  pageWidthPt = 595,
  pageHeightPt = 842,
): Uint8Array {
  const encoder = new TextEncoder()
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data
    chunks.push(bytes)
    length += bytes.length
  }
  const object = (id: number, body: () => void) => {
    offsets[id] = length
    push(`${id} 0 obj\n`)
    body()
    push('\nendobj\n')
  }
  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  const pageIds = pages.map((_, i) => 3 + i * 3)
  object(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'))
  object(2, () => push(`<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`))
  pages.forEach((page, i) => {
    const pageId = pageIds[i]!
    const imageId = pageId + 1
    const contentId = pageId + 2
    object(pageId, () => push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidthPt} ${pageHeightPt}] `
      + `/Resources << /XObject << /Im${i} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    ))
    object(imageId, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} `
        + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`)
      push(page.jpeg)
      push('\nendstream')
    })
    const content = `q ${pageWidthPt} 0 0 ${pageHeightPt} 0 0 cm /Im${i} Do Q`
    object(contentId, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`))
  })
  const xrefAt = length
  const total = 3 + pages.length * 3
  push(`xref\n0 ${total}\n0000000000 65535 f \n`)
  for (let id = 1; id < total; id++) {
    push(`${String(offsets[id] ?? 0).padStart(10, '0')} 00000 n \n`)
  }
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`)
  const out = new Uint8Array(length)
  let at = 0
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length }
  return out
}
