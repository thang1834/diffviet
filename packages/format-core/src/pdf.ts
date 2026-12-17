// PDF text extraction, embedded page images and vector primitives,
// client-side (#31, #32). Own parser: indirect objects, FlateDecode
// streams, Tj/TJ text with ToUnicode CMaps, plus a content-stream subset
// exposed as primitives so two PDFs can be compared by drawing
// operations and re-rendered on canvas: lines/rects/paths with real
// cubic Bézier segments (c/v/y keep both control points), basic
// clipping paths (W/W* + n, saved/restored by q/Q), CTM transforms
// (cm), fill/stroke colors (gray/RGB/CMYK + sc/SC), dash patterns and
// positioned text. Not covered: transparency/ExtGState alpha, patterns/
// shadings, soft masks, inline-image pixels, Type3 glyphs, Form XObject
// recursion (Do), object streams / xref streams (objects inside them
// are invisible to this parser), inherited MediaBox from a Pages node
// when the page dict has none (612x792 fallback), and full font shaping
// — text uses the same ToUnicode/WinAnsi decoding as page text, with
// approximate advance widths.
export interface PdfPage {
  index: number
  text: string
  lines: string[]
  /** MediaBox (or CropBox) size in points; 612x792 when not declared. */
  width: number
  height: number
}
export interface PdfEmbeddedImage {
  page: number
  width: number
  height: number
  filter: string
  colorSpace: string
  bitsPerComponent: number
  data: Uint8Array
}
export type PdfColor = [number, number, number]

export interface PdfPoint { x: number, y: number }

/** One path-construction step, already in page space (CTM applied). */
export type PdfPathSegment =
  | { type: 'move', to: PdfPoint }
  | { type: 'line', to: PdfPoint }
  | { type: 'curve', c1: PdfPoint, c2: PdfPoint, to: PdfPoint }
  | { type: 'close' }

/** Basic clipping path active while a primitive was painted (W/W*). */
export interface PdfClip {
  segments: PdfPathSegment[]
  rule: 'nonzero' | 'evenodd'
}

interface PdfPaintExtras {
  /** Present only when a clipping path was active. */
  clip?: PdfClip
  /** Dash pattern from `d`, present only when non-solid. */
  dash?: number[]
}

export type PdfPrimitive =
  | ({ kind: 'line', page: number, x1: number, y1: number, x2: number, y2: number, stroke: PdfColor | null, lineWidth: number } & PdfPaintExtras)
  | ({ kind: 'rect', page: number, x: number, y: number, width: number, height: number, fill: PdfColor | null, stroke: PdfColor | null, lineWidth: number } & PdfPaintExtras)
  | ({ kind: 'path', page: number, points: PdfPoint[], segments: PdfPathSegment[], closed: boolean, fill: PdfColor | null, stroke: PdfColor | null, lineWidth: number } & PdfPaintExtras)
  | ({ kind: 'text', page: number, x: number, y: number, text: string, fontSize: number, fill: PdfColor | null } & PdfPaintExtras)

export interface ParsedPdf {
  pages: PdfPage[]
  images: PdfEmbeddedImage[]
  primitives: PdfPrimitive[]
  /** True when the primitive cap was hit and later drawing ops were dropped. */
  primitivesTruncated: boolean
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
  const primitives: PdfPrimitive[] = []
  let primitivesTruncated = false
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
    const pagePrimitives = extractPrimitives(content, fonts, index + 1)
    for (const primitive of pagePrimitives) {
      if (primitives.length >= MAX_PRIMITIVES) { primitivesTruncated = true; break }
      primitives.push(primitive)
    }
    const box = page.dict.match(/\/(?:MediaBox|CropBox)\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/)
    const pageWidth = box ? Math.abs(Number(box[3]) - Number(box[1])) : 612
    const pageHeight = box ? Math.abs(Number(box[4]) - Number(box[2])) : 792
    pages.push({
      index: index + 1,
      text,
      lines: text ? text.split('\n').map(l => l.trim()).filter(Boolean) : [],
      width: pageWidth > 0 ? pageWidth : 612,
      height: pageHeight > 0 ? pageHeight : 792,
    })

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
  return { pages, images, primitives, primitivesTruncated, encrypted }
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

// ---- vector primitives (#32) ----------------------------------------------

const MAX_PRIMITIVES = 20_000

type Operand =
  | { t: 'num', v: number }
  | { t: 'name', v: string }
  | { t: 'str', codes: number[] }
  | { t: 'arr', items: Operand[] }
  | { t: 'other' }

interface Token { op?: string, operand?: Operand }

function tokenizeContent(content: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  const isWs = (c: string) => ' \t\r\n\f\0'.includes(c)
  const isDelim = (c: string) => '()<>[]{}/%'.includes(c)

  function readArray(): Operand {
    const items: Operand[] = []
    i++ // [
    while (i < content.length) {
      skipWsAndComments()
      if (content[i] === ']') { i++; break }
      const before = i
      const token = readToken()
      if (token?.operand) items.push(token.operand)
      if (i === before) i++
    }
    return { t: 'arr', items }
  }
  function skipWsAndComments() {
    while (i < content.length) {
      if (isWs(content[i]!)) i++
      else if (content[i] === '%') { while (i < content.length && content[i] !== '\n') i++ }
      else break
    }
  }
  function readToken(): Token | null {
    skipWsAndComments()
    if (i >= content.length) return null
    const c = content[i]!
    if (c === '(') {
      let depth = 0
      let raw = ''
      while (i < content.length) {
        const ch = content[i++]!
        if (ch === '\\' && i < content.length) { raw += ch + content[i++]!; continue }
        if (ch === '(') { depth++; if (depth > 1) raw += ch; continue }
        if (ch === ')') { depth--; if (depth === 0) break; raw += ch; continue }
        raw += ch
      }
      return { operand: { t: 'str', codes: decodeLiteral(raw) } }
    }
    if (c === '<' && content[i + 1] !== '<') {
      const end = content.indexOf('>', i)
      const hex = content.slice(i + 1, end < 0 ? content.length : end).replace(/\s/g, '')
      i = end < 0 ? content.length : end + 1
      const codes: number[] = []
      for (let k = 0; k + 2 <= hex.length; k += 2) codes.push(parseInt(hex.slice(k, k + 2), 16))
      return { operand: { t: 'str', codes } }
    }
    if (c === '<' || c === '>') { // << >> dict delimiters: skip both chars
      i += 2
      return { operand: { t: 'other' } }
    }
    if (c === '[') return { operand: readArray() }
    if (c === '/') {
      let name = ''
      i++
      while (i < content.length && !isWs(content[i]!) && !isDelim(content[i]!)) name += content[i++]!
      return { operand: { t: 'name', v: name } }
    }
    let word = ''
    while (i < content.length && !isWs(content[i]!) && !isDelim(content[i]!)) word += content[i++]!
    if (!word) { i++; return { operand: { t: 'other' } } }
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) return { operand: { t: 'num', v: Number(word) } }
    if (word === 'BI') {
      // Inline image: skip raw data up to the EI marker (approximate; the
      // data itself is not a vector primitive).
      const end = content.slice(i).search(/\sEI(?=[\s]|$)/)
      i = end < 0 ? content.length : i + end + 3
      return { op: 'BI' }
    }
    return { op: word }
  }

  while (i < content.length) {
    const token = readToken()
    if (token) tokens.push(token)
  }
  return tokens
}

type Matrix = [number, number, number, number, number, number]
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

function applyMatrix(m: Matrix, x: number, y: number): { x: number, y: number } {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }
}
/** Matrix that applies `inner` first, then `outer` (PDF `cm` semantics). */
function concatMatrix(outer: Matrix, inner: Matrix): Matrix {
  return [
    outer[0] * inner[0] + outer[2] * inner[1],
    outer[1] * inner[0] + outer[3] * inner[1],
    outer[0] * inner[2] + outer[2] * inner[3],
    outer[1] * inner[2] + outer[3] * inner[3],
    outer[0] * inner[4] + outer[2] * inner[5] + outer[4],
    outer[1] * inner[4] + outer[3] * inner[5] + outer[5],
  ]
}

interface GraphicsState {
  fill: PdfColor
  stroke: PdfColor
  lineWidth: number
  ctm: Matrix
  clip: PdfClip | null
  dash: number[]
}

interface Subpath {
  points: PdfPoint[]
  segments: PdfPathSegment[]
  closed: boolean
  rect?: { x: number, y: number, width: number, height: number }
}

function extractPrimitives(
  content: string,
  fonts: Map<string, { cmap: Map<number, string> | null, twoByte: boolean }>,
  page: number,
): PdfPrimitive[] {
  const primitives: PdfPrimitive[] = []
  let state: GraphicsState = { fill: [0, 0, 0], stroke: [0, 0, 0], lineWidth: 1, ctm: IDENTITY, clip: null, dash: [] }
  const stack: GraphicsState[] = []
  let subpaths: Subpath[] = []
  let current: Subpath | null = null
  // W/W* mark the current path as the next clip; it takes effect when
  // the path is ended (usually `n`), per PDF 32000 §8.5.4.
  let pendingClip: PdfClip | null = null
  let fontName = ''
  let fontSize = 0
  let textScale = 1
  let leading = 0
  let textPos = { x: 0, y: 0 }
  let lineStart = { x: 0, y: 0 }
  let operands: Operand[] = []

  const nums = () => operands.filter((o): o is { t: 'num', v: number } => o.t === 'num').map(o => o.v)
  const round = (v: number) => Math.round(v * 100) / 100
  const color = (values: number[]): PdfColor | null => {
    if (values.length === 1) return [values[0]!, values[0]!, values[0]!]
    if (values.length === 3) return [values[0]!, values[1]!, values[2]!]
    if (values.length === 4) {
      const [c, m, y, k] = values as [number, number, number, number]
      return [(1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)]
    }
    return null
  }
  const point = (x: number, y: number) => {
    const p = applyMatrix(state.ctm, x, y)
    return { x: round(p.x), y: round(p.y) }
  }

  function paintExtras(): PdfPaintExtras {
    return {
      ...(state.clip ? { clip: state.clip } : {}),
      ...(state.dash.length ? { dash: [...state.dash] } : {}),
    }
  }

  function endPath() {
    if (pendingClip) {
      // Intersecting with a previous clip is approximated by replacing
      // it (basic clipping); nested clips are recorded in the docs as
      // a known limit.
      state.clip = pendingClip
      pendingClip = null
    }
    subpaths = []
    current = null
  }

  function paint(fillIt: boolean, strokeIt: boolean) {
    for (const sub of subpaths) {
      if (primitives.length >= MAX_PRIMITIVES) break
      const fill = fillIt ? state.fill : null
      const stroke = strokeIt ? state.stroke : null
      const hasCurve = sub.segments.some(segment => segment.type === 'curve')
      if (sub.rect && sub.points.length === 4) {
        primitives.push({
          kind: 'rect', page,
          x: round(sub.rect.x), y: round(sub.rect.y),
          width: round(sub.rect.width), height: round(sub.rect.height),
          fill, stroke, lineWidth: state.lineWidth, ...paintExtras(),
        })
      } else if (sub.points.length === 2 && !sub.closed && !hasCurve) {
        primitives.push({
          kind: 'line', page,
          x1: sub.points[0]!.x, y1: sub.points[0]!.y,
          x2: sub.points[1]!.x, y2: sub.points[1]!.y,
          stroke: stroke ?? fill, lineWidth: state.lineWidth, ...paintExtras(),
        })
      } else if (sub.points.length >= 2 || hasCurve) {
        primitives.push({
          kind: 'path', page, points: sub.points, segments: sub.segments,
          closed: sub.closed, fill, stroke, lineWidth: state.lineWidth,
          ...paintExtras(),
        })
      }
    }
    endPath()
  }

  function showText(text: string) {
    if (!text) return
    const p = point(textPos.x, textPos.y)
    primitives.push({
      kind: 'text', page, x: p.x, y: p.y, text,
      fontSize: round(fontSize * textScale), fill: state.fill,
      ...(state.clip ? { clip: state.clip } : {}),
    })
    // Approximate advance so a following Tj on the same line lands nearby;
    // exact glyph widths need the font's width table (not parsed).
    textPos = { x: textPos.x + text.length * fontSize * 0.5, y: textPos.y }
  }
  function decodeOperand(operand: Operand | undefined): string {
    if (!operand) return ''
    const font = fonts.get(fontName)
    if (operand.t === 'str') {
      return codesToText(operand.codes, font?.cmap ?? null, font?.twoByte ?? false)
    }
    if (operand.t === 'arr') {
      let out = ''
      for (const item of operand.items) {
        if (item.t === 'str') out += codesToText(item.codes, font?.cmap ?? null, font?.twoByte ?? false)
        else if (item.t === 'num' && item.v < -120) out += ' '
      }
      return out
    }
    return ''
  }

  for (const token of tokenizeContent(content)) {
    if (token.operand) { operands.push(token.operand); continue }
    const op = token.op!
    const n = nums()
    switch (op) {
      case 'q': stack.push({ ...state, fill: [...state.fill] as PdfColor, stroke: [...state.stroke] as PdfColor, dash: [...state.dash] }); break
      case 'Q': state = stack.pop() ?? state; break
      case 'cm':
        if (n.length >= 6) state.ctm = concatMatrix(state.ctm, n.slice(0, 6) as Matrix)
        break
      case 'w': if (n.length >= 1) state.lineWidth = n[0]!; break
      case 'rg': { const c = color(n.slice(0, 3)); if (c) state.fill = c; break }
      case 'RG': { const c = color(n.slice(0, 3)); if (c) state.stroke = c; break }
      case 'g': { const c = color(n.slice(0, 1)); if (c) state.fill = c; break }
      case 'G': { const c = color(n.slice(0, 1)); if (c) state.stroke = c; break }
      case 'k': { const c = color(n.slice(0, 4)); if (c) state.fill = c; break }
      case 'K': { const c = color(n.slice(0, 4)); if (c) state.stroke = c; break }
      case 'sc': case 'scn': { const c = color(n); if (c) state.fill = c; break }
      case 'SC': case 'SCN': { const c = color(n); if (c) state.stroke = c; break }
      case 'd': {
        // Dash pattern: [array] phase d — array operand, phase ignored.
        const array = operands.find(o => o.t === 'arr')
        state.dash = array?.t === 'arr'
          ? array.items.filter((item): item is { t: 'num', v: number } => item.t === 'num').map(item => item.v)
          : []
        break
      }
      case 'm':
        if (n.length >= 2) {
          const to = point(n[0]!, n[1]!)
          current = { points: [to], segments: [{ type: 'move', to }], closed: false }
          subpaths.push(current)
        }
        break
      case 'l':
        if (n.length >= 2) {
          if (!current) { current = { points: [], segments: [], closed: false }; subpaths.push(current) }
          const to = point(n[0]!, n[1]!)
          current.points.push(to)
          current.segments.push({ type: 'line', to })
        }
        break
      case 'c': // Cubic Bézier: both control points kept, CTM applied.
        if (n.length >= 6 && current) {
          const to = point(n[4]!, n[5]!)
          current.points.push(to)
          current.segments.push({ type: 'curve', c1: point(n[0]!, n[1]!), c2: point(n[2]!, n[3]!), to })
        }
        break
      case 'v': case 'y': {
        // v: first control point = current point; y: second = end point.
        if (n.length >= 4 && current) {
          const to = point(n[2]!, n[3]!)
          const given = point(n[0]!, n[1]!)
          const last = current.points[current.points.length - 1] ?? to
          current.points.push(to)
          current.segments.push({
            type: 'curve',
            c1: op === 'v' ? last : given,
            c2: op === 'v' ? given : to,
            to,
          })
        }
        break
      }
      case 'h':
        if (current) {
          current.closed = true
          current.segments.push({ type: 'close' })
        }
        break
      case 're':
        if (n.length >= 4) {
          const [x, y, w, h] = n as [number, number, number, number]
          const corners = [point(x, y), point(x + w, y), point(x + w, y + h), point(x, y + h)]
          const xs = corners.map(c => c.x)
          const ys = corners.map(c => c.y)
          const axisAligned = new Set(xs).size === 2 && new Set(ys).size === 2
          current = {
            points: corners,
            segments: [
              { type: 'move', to: corners[0]! },
              { type: 'line', to: corners[1]! },
              { type: 'line', to: corners[2]! },
              { type: 'line', to: corners[3]! },
              { type: 'close' },
            ],
            closed: true,
            rect: axisAligned
              ? {
                  x: Math.min(...xs), y: Math.min(...ys),
                  width: Math.max(...xs) - Math.min(...xs),
                  height: Math.max(...ys) - Math.min(...ys),
                }
              : undefined,
          }
          subpaths.push(current)
        }
        break
      case 'W': case 'W*':
        // Basic clipping: remember the current path; it becomes the
        // active clip when the path ends (n or a painting operator).
        pendingClip = {
          segments: subpaths.flatMap(sub => sub.segments),
          rule: op === 'W*' ? 'evenodd' : 'nonzero',
        }
        break
      case 'S': paint(false, true); break
      case 's': if (current) current.closed = true; paint(false, true); break
      case 'f': case 'F': case 'f*': paint(true, false); break
      case 'B': case 'B*': paint(true, true); break
      case 'b': case 'b*':
        if (current) current.closed = true
        paint(true, true)
        break
      case 'n': endPath(); break
      case 'BT': textPos = { x: 0, y: 0 }; lineStart = { x: 0, y: 0 }; textScale = 1; break
      case 'Tf': {
        const name = operands.find(o => o.t === 'name')
        if (name?.t === 'name') fontName = name.v
        if (n.length >= 1) fontSize = n[n.length - 1]!
        break
      }
      case 'TL': if (n.length >= 1) leading = n[0]!; break
      case 'Td': case 'TD':
        if (n.length >= 2) {
          if (op === 'TD') leading = -n[1]!
          lineStart = { x: lineStart.x + n[0]!, y: lineStart.y + n[1]! }
          textPos = { ...lineStart }
        }
        break
      case 'Tm':
        if (n.length >= 6) {
          lineStart = { x: n[4]!, y: n[5]! }
          textPos = { ...lineStart }
          // Effective size from the text matrix scale (rotation keeps
          // the magnitude; skew is approximated away).
          textScale = Math.hypot(n[0]!, n[1]!) || 1
        }
        break
      case 'T*':
        lineStart = { x: lineStart.x, y: lineStart.y - (leading || fontSize * 1.2) }
        textPos = { ...lineStart }
        break
      case 'Tj': showText(decodeOperand(operands[operands.length - 1])); break
      case 'TJ': showText(decodeOperand(operands[operands.length - 1])); break
      case "'": case '"': {
        lineStart = { x: lineStart.x, y: lineStart.y - (leading || fontSize * 1.2) }
        textPos = { ...lineStart }
        showText(decodeOperand(operands[operands.length - 1]))
        break
      }
      default: break // ExtGState (gs), XObject Do, shadings: not tracked
    }
    operands = []
    if (primitives.length >= MAX_PRIMITIVES) break
  }
  return primitives
}

export interface PdfPrimitiveDiff {
  identical: boolean
  unchanged: number
  /** Primitives present (extra times) in the right document. */
  added: PdfPrimitive[]
  /** Primitives present (extra times) in the left document. */
  removed: PdfPrimitive[]
}

function primitiveKey(primitive: PdfPrimitive): string {
  return JSON.stringify(primitive, (_key, value: unknown) =>
    typeof value === 'number' ? Math.round(value * 100) / 100 : value)
}

/** Multiset comparison of two primitive lists (order-insensitive). */
export function diffPdfPrimitives(
  left: PdfPrimitive[],
  right: PdfPrimitive[],
): PdfPrimitiveDiff {
  const counts = new Map<string, { primitive: PdfPrimitive, count: number }>()
  for (const primitive of left) {
    const key = primitiveKey(primitive)
    const entry = counts.get(key) ?? { primitive, count: 0 }
    entry.count++
    counts.set(key, entry)
  }
  const added: PdfPrimitive[] = []
  let unchanged = 0
  for (const primitive of right) {
    const entry = counts.get(primitiveKey(primitive))
    if (entry && entry.count > 0) { entry.count--; unchanged++ }
    else added.push(primitive)
  }
  const removed: PdfPrimitive[] = []
  for (const entry of counts.values()) {
    for (let i = 0; i < entry.count; i++) removed.push(entry.primitive)
  }
  return { identical: added.length === 0 && removed.length === 0, unchanged, added, removed }
}

export interface PdfPagePrimitiveDiff extends PdfPrimitiveDiff {
  page: number
}

/** Per-page primitive diff (#32): pages present on only one side report
 *  every primitive as added/removed. Sorted by page number. */
export function diffPdfPrimitivesByPage(
  left: PdfPrimitive[],
  right: PdfPrimitive[],
): PdfPagePrimitiveDiff[] {
  const pages = new Set<number>()
  for (const primitive of [...left, ...right]) pages.add(primitive.page)
  return [...pages].sort((a, b) => a - b).map(page => ({
    page,
    ...diffPdfPrimitives(
      left.filter(primitive => primitive.page === page),
      right.filter(primitive => primitive.page === page),
    ),
  }))
}

/** Axis-aligned bounds of one page's primitives in PDF points (control
 *  points included, so curves never render outside the reported box).
 *  Null when the page has no primitives. */
export function pdfPrimitiveBounds(
  primitives: PdfPrimitive[],
): { minX: number, minY: number, maxX: number, maxY: number } | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const eat = (x: number, y: number) => {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  for (const primitive of primitives) {
    if (primitive.kind === 'line') {
      eat(primitive.x1, primitive.y1)
      eat(primitive.x2, primitive.y2)
    } else if (primitive.kind === 'rect') {
      eat(primitive.x, primitive.y)
      eat(primitive.x + primitive.width, primitive.y + primitive.height)
    } else if (primitive.kind === 'path') {
      for (const segment of primitive.segments) {
        if (segment.type === 'curve') {
          eat(segment.c1.x, segment.c1.y)
          eat(segment.c2.x, segment.c2.y)
          eat(segment.to.x, segment.to.y)
        } else if (segment.type !== 'close') {
          eat(segment.to.x, segment.to.y)
        }
      }
    } else {
      eat(primitive.x, primitive.y)
      eat(primitive.x + primitive.text.length * primitive.fontSize * 0.5, primitive.y + primitive.fontSize)
    }
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null
}

// ---- canvas rendering from primitives (#32) --------------------------------
// Structural subset of CanvasRenderingContext2D so the renderer is
// unit-testable with a recording fake and format-core needs no DOM lib.

export interface PdfCanvasContext {
  save(): void
  restore(): void
  beginPath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void
  closePath(): void
  rect(x: number, y: number, width: number, height: number): void
  clip(rule?: 'nonzero' | 'evenodd'): void
  fill(rule?: 'nonzero' | 'evenodd'): void
  stroke(): void
  fillText(text: string, x: number, y: number): void
  setLineDash(segments: number[]): void
  fillStyle: string
  strokeStyle: string
  lineWidth: number
  font: string
  textBaseline: string
}

function cssColor(color: PdfColor | null, fallback = '#000000'): string {
  if (!color) return fallback
  const channel = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255)
  return `rgb(${channel(color[0])},${channel(color[1])},${channel(color[2])})`
}

/**
 * Draw one page's primitives onto a canvas context. PDF space has its
 * origin at the bottom-left with y up; canvas y is down, so every y is
 * flipped against the page height and scaled to fit the target box
 * while preserving aspect. This is a vector re-render of the parsed
 * subset, not a full PDF renderer: fonts fall back to a generic
 * sans-serif and unsupported operators (shading, transparency, Form
 * XObjects) are absent, as documented at the top of this file.
 */
export function drawPdfPrimitives(
  ctx: PdfCanvasContext,
  primitives: PdfPrimitive[],
  options: { pageWidth: number, pageHeight: number, width: number, height: number, background?: string },
): void {
  const scale = Math.min(options.width / options.pageWidth, options.height / options.pageHeight)
  const offsetX = (options.width - options.pageWidth * scale) / 2
  const offsetY = (options.height - options.pageHeight * scale) / 2
  const px = (x: number) => offsetX + x * scale
  const py = (y: number) => offsetY + (options.pageHeight - y) * scale

  ctx.save()
  if (options.background) {
    ctx.fillStyle = options.background
    ctx.beginPath()
    ctx.rect(0, 0, options.width, options.height)
    ctx.fill()
  }

  const traceSegments = (segments: PdfPathSegment[]) => {
    ctx.beginPath()
    for (const segment of segments) {
      if (segment.type === 'move') ctx.moveTo(px(segment.to.x), py(segment.to.y))
      else if (segment.type === 'line') ctx.lineTo(px(segment.to.x), py(segment.to.y))
      else if (segment.type === 'curve') {
        ctx.bezierCurveTo(
          px(segment.c1.x), py(segment.c1.y),
          px(segment.c2.x), py(segment.c2.y),
          px(segment.to.x), py(segment.to.y),
        )
      } else ctx.closePath()
    }
  }

  for (const primitive of primitives) {
    ctx.save()
    if (primitive.clip) {
      traceSegments(primitive.clip.segments)
      ctx.clip(primitive.clip.rule)
    }
    ctx.setLineDash(primitive.dash ? primitive.dash.map(v => v * scale) : [])
    if (primitive.kind === 'text') {
      ctx.fillStyle = cssColor(primitive.fill)
      ctx.font = `${Math.max(1, primitive.fontSize * scale)}px sans-serif`
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(primitive.text, px(primitive.x), py(primitive.y))
    } else {
      if (primitive.kind === 'line') {
        ctx.beginPath()
        ctx.moveTo(px(primitive.x1), py(primitive.y1))
        ctx.lineTo(px(primitive.x2), py(primitive.y2))
      } else if (primitive.kind === 'rect') {
        ctx.beginPath()
        // Canvas rect from the flipped top edge.
        ctx.rect(
          px(primitive.x), py(primitive.y + primitive.height),
          primitive.width * scale, primitive.height * scale,
        )
      } else {
        traceSegments(primitive.segments)
        if (primitive.closed) ctx.closePath()
      }
      const fill = primitive.kind === 'line' ? null : primitive.fill
      const stroke = primitive.stroke
      if (fill) {
        ctx.fillStyle = cssColor(fill)
        ctx.fill()
      }
      if (stroke) {
        ctx.strokeStyle = cssColor(stroke)
        ctx.lineWidth = Math.max(0.5, primitive.lineWidth * scale)
        ctx.stroke()
      }
    }
    ctx.restore()
  }
  ctx.restore()
}
