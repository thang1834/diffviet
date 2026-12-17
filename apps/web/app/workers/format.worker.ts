// Worker for heavy format parsing (Excel/PDF/Office/ZIP) so the UI
// thread stays responsive. No network access; bytes arrive by postMessage.
interface FormatRequest {
  id: number
  action: 'workbook' | 'pdf' | 'docx' | 'pptx' | 'zip-entries'
  bytes: ArrayBuffer
  extension?: string
}

self.onmessage = async (event: MessageEvent<FormatRequest>) => {
  const { id, action, bytes, extension } = event.data
  try {
    const data = new Uint8Array(bytes)
    let result: unknown
    if (action === 'workbook') {
      const office = await import('@diffviet/format-core/office')
      result = await office.parseWorkbook(data, extension ?? '')
    } else if (action === 'pdf') {
      const pdf = await import('@diffviet/format-core/pdf')
      const parsed = await pdf.parsePdf(data)
      // Embedded image bytes are transferred back for page-image compare;
      // vector primitives (#32) go back for the per-page canvas diff.
      result = {
        pages: parsed.pages,
        primitives: parsed.primitives,
        primitivesTruncated: parsed.primitivesTruncated,
        images: parsed.images.map(image => ({ ...image, data: image.data.buffer.slice(
          image.data.byteOffset, image.data.byteOffset + image.data.byteLength,
        ) })),
      }
    } else if (action === 'docx') {
      const office = await import('@diffviet/format-core/office')
      result = await office.parseDocx(data)
    } else if (action === 'pptx') {
      const office = await import('@diffviet/format-core/office')
      result = await office.parsePptx(data)
    } else {
      const archive = await import('@diffviet/format-core/archive')
      result = await archive.entriesFromZip(data)
    }
    self.postMessage({ id, type: 'result', result })
  } catch (error) {
    self.postMessage({
      id,
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
