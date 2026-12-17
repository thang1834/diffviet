// PDF text extraction + embedded page images, client-side (#31, #32).
// Own parser: indirect objects, FlateDecode streams, Tj/TJ text with
// ToUnicode CMaps. Full vector rendering is out of scope — page-image
// comparison uses embedded raster images and says so in the UI.
export interface PdfPage { index: number, text: string, lines: string[] }
export interface PdfEmbeddedImage {
  page: number
  width: number
  height: number
  filter: string
  colorSpace: string
  bitsPerComponent: number
  data: Uint8Array
}
export interface ParsedPdf {
  pages: PdfPage[]
  images: PdfEmbeddedImage[]
  encrypted: boolean
}

interface PdfObject { id: number, dict: string, stream?: Uint8Array, streamStart?: number, body?: string }

function latin1(bytes: Uint8Array): string {
  let out = ''
  const chunk = 8192
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return out
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const stream = new Blob([bytes as BlobPart]).stream()
        .pipeThrough(new DecompressionStream(format))
      return new Uint8Array(await new Response(stream).arrayBuffer())
    } catch { /* try next */ }
  }
  throw new Error('Không giải nén được stream PDF (FlateDecode).')
}

function parseObjects(source: string, bytes: Uint8Array): Map<number, PdfObject> {
  const objects = new Map<number, PdfObject>()
  const pattern = /(\d+)\s+(\d+)\s+obj\b/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(source)) !== null) {
    const id = Number(match[1])
    const bodyStart = match.index + match[0].length
    const end = source.indexOf('endobj', bodyStart)
    if (end < 0) break
    const body = source.slice(bodyStart, end)
    const streamAt = body.indexOf('stream')
    let dict = body
    let stream: Uint8Array | undefined
    if (streamAt >= 0) {
      dict = body.slice(0, streamAt)
      let dataStart = bodyStart + streamAt + 'stream'.length
      if (source[dataStart] === '\r') dataStart++
      if (source[dataStart] === '\n') dataStart++
      const streamEnd = source.indexOf('endstream', dataStart)
      const available = (streamEnd < 0 ? end : streamEnd) - dataStart
      stream = bytes.subarray(dataStart, dataStart + Math.max(0, available - 1))
      objects.set(id, { id, dict, stream, streamStart: dataStart, body })
      pattern.lastIndex = end + 6
      continue
    }
    objects.set(id, { id, dict, stream, body })
    pattern.lastIndex = end + 6
  }
  // Resolve /Length (direct or indirect reference) now all objects exist.
  for (const object of objects.values()) {
    if (!object.stream || object.streamStart === undefined) continue
    const indirect = object.dict.match(/\/Length\s+(\d+)\s+\d+\s+R/)
    const direct = object.dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/)
    let declared = 0
    if (indirect) declared = Number(objects.get(Number(indirect[1]))?.body?.trim() ?? 0)
    else if (direct) declared = Number(direct[1])
    if (declared > 0 && declared <= object.stream.length + 1) {
      object.stream = bytes.subarray(object.streamStart, object.streamStart + declared)
    }
  }
  return objects
}

async function decodedStream(object: PdfObject): Promise<Uint8Array | null> {
  if (!object.stream) return null
  if (/\/FlateDecode/.test(object.dict)) {
    try { return await inflate(object.stream) } catch { return null }
  }
  return object.stream
}

function parseToUnicode(text: string): Map<number, string> {
  const map = new Map<number, string>()
  const hexToString = (hex: string) => {
    const clean = hex.replace(/\s/g, '')
    let out = ''
    for (let i = 0; i + 4 <= clean.length; i += 4) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16))
    }
    if (clean.length % 4 === 2) out += String.fromCharCode(parseInt(clean.slice(-2), 16))
    return out
  }
  for (const match of text.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
    // bfchar pairs are handled below in order; this catches simple pairs.
    void match
  }
  const bfchar = text.match(/beginbfchar([\s\S]*?)endbfchar/g) ?? []
  for (const block of bfchar) {
    for (const match of block.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      map.set(parseInt(match[1]!, 16), hexToString(match[2]!))
    }
  }
  const bfrange = text.match(/beginbfrange([\s\S]*?)endbfrange/g) ?? []
  for (const block of bfrange) {
    for (const match of block.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const from = parseInt(match[1]!, 16)
      const to = parseInt(match[2]!, 16)
      const start = parseInt(match[3]!, 16)
      for (let code = from; code <= to && code - from < 4096; code++) {
        map.set(code, String.fromCharCode(start + (code - from)))
      }
    }
    for (const match of block.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([^\]]+)\]/g)) {
      const from = parseInt(match[1]!, 16)
      const values = [...match[3]!.matchAll(/<([0-9A-Fa-f]+)>/g)]
      values.forEach((value, i) => map.set(from + i, hexToString(value[1]!)))
    }
  }
  return map
}

function decodeLiteral(raw: string): number[] {
  const codes: number[] = []
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i]!
    if (char === '\\' && i + 1 < raw.length) {
      const next = raw[++i]!
      if (next === 'n') codes.push(10)
      else if (next === 'r') codes.push(13)
      else if (next === 't') codes.push(9)
      else if (next >= '0' && next <= '7') {
        let octal = next
        while (octal.length < 3 && (raw[i + 1] ?? '') >= '0' && (raw[i + 1] ?? '') <= '7') octal += raw[++i]
        codes.push(parseInt(octal, 8))
      } else codes.push(next.charCodeAt(0))
    } else codes.push(char.charCodeAt(0) & 0xff)
  }
  return codes
}

function codesToText(codes: number[], cmap: Map<number, string> | null, twoByte: boolean): string {
  if (cmap && cmap.size) {
    let out = ''
    if (twoByte) {
      for (let i = 0; i + 1 < codes.length; i += 2) {
        const code = (codes[i]! << 8) | codes[i + 1]!
        out += cmap.get(code) ?? ''
      }
      return out
    }
    for (const code of codes) out += cmap.get(code) ?? String.fromCharCode(code)
    return out
  }
  if (twoByte) {
    let out = ''
    for (let i = 0; i + 1 < codes.length; i += 2) {
      out += String.fromCharCode((codes[i]! << 8) | codes[i + 1]!)
    }
    return out
  }
  return new TextDecoder('windows-1252').decode(new Uint8Array(codes))
}

async function extractPageText(
  content: string,
  fonts: Map<string, { cmap: Map<number, string> | null, twoByte: boolean }>,
): Promise<string> {
  let out = ''
  let currentFont = ''
  const tokenPattern = /\((?:\\.|[^()\\])*\)|<([0-9A-Fa-f\s]+)>|\[([^\]]*)\]|\/([A-Za-z0-9]+)\s+[\d.]+\s+Tf|(-?[\d.]+)\s+(-?[\d.]+)\s+(?:Td|TD)|\bT\*|\b(?:Tj|TJ|'|")\b/g
  let pendingString: number[] | null = null
  let pendingArray: string | null = null
  let match: RegExpExecArray | null
  while ((match = tokenPattern.exec(content)) !== null) {
    const token = match[0]
    if (token.startsWith('(')) {
      pendingString = decodeLiteral(token.slice(1, -1))
      pendingArray = null
    } else if (match[1] !== undefined && token.startsWith('<')) {
      const hex = match[1].replace(/\s/g, '')
      pendingString = []
      for (let i = 0; i + 2 <= hex.length; i += 2) pendingString.push(parseInt(hex.slice(i, i + 2), 16))
      pendingArray = null
    } else if (match[2] !== undefined) {
      pendingArray = match[2]
      pendingString = null
    } else if (match[3] !== undefined) {
      currentFont = match[3]
    } else if (token === 'T*' || /Td|TD/.test(token)) {
      if (out && !out.endsWith('\n')) out += '\n'
    } else if (token === 'Tj' || token === "'" || token === '"') {
      const font = fonts.get(currentFont)
      if (pendingString) out += codesToText(pendingString, font?.cmap ?? null, font?.twoByte ?? false)
      if (token !== 'Tj') out += '\n'
      pendingString = null
    } else if (token === 'TJ') {
      const font = fonts.get(currentFont)
      if (pendingArray !== null) {
        for (const part of pendingArray.matchAll(/\((?:\\.|[^()\\])*\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)/g)) {
          if (part[0].startsWith('(')) {
            out += codesToText(decodeLiteral(part[0].slice(1, -1)), font?.cmap ?? null, font?.twoByte ?? false)
          } else if (part[1] !== undefined) {
            const hex = part[1].replace(/\s/g, '')
            const codes: number[] = []
            for (let i = 0; i + 2 <= hex.length; i += 2) codes.push(parseInt(hex.slice(i, i + 2), 16))
            out += codesToText(codes, font?.cmap ?? null, font?.twoByte ?? false)
          } else if (part[2] !== undefined && Number(part[2]) < -120) {
            out += ' '
          }
        }
      }
      pendingArray = null
    }
  }
  return out
}

export async function parsePdf(bytes: Uint8Array): Promise<ParsedPdf> {
  const source = latin1(bytes)
  if (!source.startsWith('%PDF-')) throw new Error('File không phải PDF hợp lệ.')
  const encrypted = /\/Encrypt\b/.test(source)
  if (encrypted) {
    throw new Error('PDF được bảo vệ bằng mật khẩu/mã hoá — DiffViet chưa mở PDF mã hoá; hãy gỡ mật khẩu rồi thử lại. Mật khẩu không bao giờ được gửi đi đâu.')
  }
  const objects = parseObjects(source, bytes)

  // Font resources: name -> {cmap, twoByte}; collect globally (names are
  // usually unique enough across pages in generated PDFs).
  const fonts = new Map<string, { cmap: Map<number, string> | null, twoByte: boolean }>()
  for (const object of objects.values()) {
    for (const match of object.dict.matchAll(/\/([A-Za-z0-9]+)\s+(\d+)\s+\d+\s+R/g)) {
      const target = objects.get(Number(match[2]))
      if (!target || !/\/Type\s*\/Font|\/BaseFont|\/Subtype\s*\/(?:Type0|Type1|TrueType|CIDFontType)/.test(target.dict)) continue
      const toUnicodeRef = target.dict.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/)
      let cmap: Map<number, string> | null = null
      if (toUnicodeRef) {
        const cmapObject = objects.get(Number(toUnicodeRef[1]))
        const decoded = cmapObject ? await decodedStream(cmapObject) : null
        if (decoded) cmap = parseToUnicode(latin1(decoded))
      }
      const twoByte = /\/Subtype\s*\/Type0|\/CIDFontType|\/Identity-H/.test(target.dict)
        || [...objects.values()].some(o => o.dict.includes(`/DescendantFonts`) && o.dict.includes(`${target.id} 0 R`))
      fonts.set(match[1]!, { cmap, twoByte })
    }
  }

  const pageObjects = [...objects.values()]
    .filter(object => /\/Type\s*\/Page(?![a-zA-Z])/.test(object.dict))
    .sort((a, b) => a.id - b.id)

  const pages: PdfPage[] = []
  const images: PdfEmbeddedImage[] = []
  for (const [index, page] of pageObjects.entries()) {
    const contentRefs = [...page.dict.matchAll(/\/Contents\s+(?:\[([^\]]*)\]|(\d+)\s+\d+\s+R)/g)]
    let content = ''
    for (const ref of contentRefs) {
      const ids = ref[1]
        ? [...ref[1].matchAll(/(\d+)\s+\d+\s+R/g)].map(m => Number(m[1]))
        : [Number(ref[2])]
      for (const id of ids) {
        const object = objects.get(id)
        const decoded = object ? await decodedStream(object) : null
        if (decoded) content += latin1(decoded) + '\n'
      }
    }
    const text = (await extractPageText(content, fonts)).replace(/[ \t]+\n/g, '\n').trim()
    pages.push({ index: index + 1, text, lines: text ? text.split('\n').map(l => l.trim()).filter(Boolean) : [] })

    // Embedded raster images reachable from this page's resources.
    const xobjectRefs = [...page.dict.matchAll(/\/([A-Za-z0-9]+)\s+(\d+)\s+\d+\s+R/g)]
    for (const ref of xobjectRefs) {
      const object = objects.get(Number(ref[2]))
      if (!object?.stream || !/\/Subtype\s*\/Image/.test(object.dict)) continue
      const width = Number(object.dict.match(/\/Width\s+(\d+)/)?.[1] ?? 0)
      const height = Number(object.dict.match(/\/Height\s+(\d+)/)?.[1] ?? 0)
      if (!width || !height) continue
      const filter = object.dict.match(/\/Filter\s*\/?([A-Za-z0-9]+)/)?.[1] ?? ''
      const colorSpace = object.dict.match(/\/ColorSpace\s*\/?([A-Za-z0-9]+)/)?.[1] ?? ''
      const bits = Number(object.dict.match(/\/BitsPerComponent\s+(\d+)/)?.[1] ?? 8)
      let data = object.stream
      if (filter === 'FlateDecode') {
        const decoded = await decodedStream(object)
        if (!decoded) continue
        data = decoded
      }
      images.push({ page: index + 1, width, height, filter, colorSpace, bitsPerComponent: bits, data })
    }
  }
  if (!pages.length) throw new Error('Không tìm thấy trang PDF nào đọc được.')
  return { pages, images, encrypted }
}

export function embeddedImageToRgba(image: PdfEmbeddedImage): { width: number, height: number, data: Uint8ClampedArray } | null {
  if (image.filter !== 'FlateDecode' || image.bitsPerComponent !== 8) return null
  const channels = image.colorSpace === 'DeviceRGB' ? 3 : image.colorSpace === 'DeviceGray' ? 1 : 0
  if (!channels) return null
  const out = new Uint8ClampedArray(image.width * image.height * 4)
  for (let i = 0; i < image.width * image.height; i++) {
    const at = i * channels
    out[i * 4] = image.data[at] ?? 0
    out[i * 4 + 1] = channels === 3 ? (image.data[at + 1] ?? 0) : (image.data[at] ?? 0)
    out[i * 4 + 2] = channels === 3 ? (image.data[at + 2] ?? 0) : (image.data[at] ?? 0)
    out[i * 4 + 3] = 255
  }
  return { width: image.width, height: image.height, data: out }
}
