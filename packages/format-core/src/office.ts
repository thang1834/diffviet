// Office formats parsed 100% client-side (features #30, #33, #34):
// XLSX/ODS/DOCX/PPTX are ZIP+XML; legacy XLS is OLE2+BIFF8.
// No conversion server is involved — the privacy differentiator.
import { readZip, readZipText, zipEntryMap } from './zip.ts'
import { parseXml, findAll, findFirst, childByLocal, textOf, attrByLocal } from './xml.ts'
import type { XmlNode } from './xml.ts'
import type { SheetData, TableData } from './table.ts'

function columnIndex(reference: string): number {
  const letters = reference.match(/^[A-Z]+/)?.[0] ?? ''
  let index = 0
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64)
  return index - 1
}

function normalizeGrid(rows: string[][]): string[][] {
  const width = Math.max(0, ...rows.map(r => r.length))
  return rows.map(r => [...r, ...Array<string>(width - r.length).fill('')])
}

function rowsToTable(rows: string[][]): TableData {
  const width = Math.max(0, ...rows.map(r => r.length))
  const normalized = rows.map(r => [...r, ...Array<string>(width - r.length).fill('')])
  // Drop fully-empty trailing rows.
  while (normalized.length && normalized[normalized.length - 1]!.every(cell => cell === '')) normalized.pop()
  if (!normalized.length) return { headers: [], rows: [] }
  return { headers: normalized[0]!, rows: normalized.slice(1) }
}

// --- XLSX -----------------------------------------------------------------
export async function parseXlsx(bytes: Uint8Array): Promise<SheetData[]> {
  const entries = zipEntryMap(readZip(bytes))
  const sharedStrings: string[] = []
  const sharedEntry = entries.get('xl/sharedStrings.xml')
  if (sharedEntry) {
    const root = parseXml(await readZipText(sharedEntry))
    for (const item of root.children.filter(c => c.local === 'si')) {
      sharedStrings.push(findAll(item, 't').map(t => t.text).join(''))
    }
  }
  const workbookEntry = entries.get('xl/workbook.xml')
  if (!workbookEntry) throw new Error('File XLSX thiếu xl/workbook.xml.')
  const workbook = parseXml(await readZipText(workbookEntry))
  const rels = new Map<string, string>()
  const relsEntry = entries.get('xl/_rels/workbook.xml.rels')
  if (relsEntry) {
    const relsRoot = parseXml(await readZipText(relsEntry))
    for (const rel of relsRoot.children) {
      if (rel.attrs.Id && rel.attrs.Target) rels.set(rel.attrs.Id, rel.attrs.Target)
    }
  }
  const sheets: SheetData[] = []
  for (const sheetNode of findAll(workbook, 'sheet')) {
    const name = sheetNode.attrs.name ?? `Sheet${sheets.length + 1}`
    const relId = attrByLocal(sheetNode, 'id') ?? ''
    let target = rels.get(relId) ?? `worksheets/sheet${sheets.length + 1}.xml`
    if (target.startsWith('/')) target = target.slice(1)
    else if (!target.startsWith('xl/')) target = `xl/${target}`
    const sheetEntry = entries.get(target)
    if (!sheetEntry) { sheets.push({ name, table: { headers: [], rows: [] } }); continue }
    const root = parseXml(await readZipText(sheetEntry))
    const rows: string[][] = []
    const formulaRows: string[][] = []
    for (const rowNode of findAll(root, 'row')) {
      const rowIndex = Number(rowNode.attrs.r ?? rows.length + 1) - 1
      while (rows.length <= rowIndex) { rows.push([]); formulaRows.push([]) }
      const row: string[] = []
      const formulaRow: string[] = []
      for (const cell of rowNode.children.filter(c => c.local === 'c')) {
        const at = cell.attrs.r ? columnIndex(cell.attrs.r) : row.length
        while (row.length <= at) row.push('')
        const type = cell.attrs.t ?? 'n'
        const valueNode = childByLocal(cell, 'v')
        const formulaNode = childByLocal(cell, 'f')
        let value = ''
        if (type === 's' && valueNode) value = sharedStrings[Number(valueNode.text)] ?? ''
        else if (type === 'inlineStr') value = findAll(cell, 't').map(t => t.text).join('')
        else if (type === 'b' && valueNode) value = valueNode.text === '1' ? 'TRUE' : 'FALSE'
        else if (valueNode) value = valueNode.text
        else if (formulaNode) value = `=${formulaNode.text}`
        row[at] = value
        while (formulaRow.length <= at) formulaRow.push('')
        formulaRow[at] = formulaNode ? `=${formulaNode.text}` : ''
      }
      rows[rowIndex] = row
      formulaRows[rowIndex] = formulaRow
    }
    sheets.push({ name, table: rowsToTable(rows), formulas: normalizeGrid(formulaRows) })
  }
  return sheets
}

// --- ODS ------------------------------------------------------------------
export async function parseOds(bytes: Uint8Array): Promise<SheetData[]> {
  const entries = zipEntryMap(readZip(bytes))
  const content = entries.get('content.xml')
  if (!content) throw new Error('File ODS thiếu content.xml.')
  const root = parseXml(await readZipText(content))
  const sheets: SheetData[] = []
  for (const table of findAll(root, 'table')) {
    const name = attrByLocal(table, 'name') ?? `Sheet${sheets.length + 1}`
    const rows: string[][] = []
    const formulaRows: string[][] = []
    const collectRows = (node: XmlNode) => {
      for (const child of node.children) {
        if (child.local === 'table-row') {
          const repeat = Math.min(Number(attrByLocal(child, 'number-rows-repeated') ?? 1), 1000)
          const row: string[] = []
          const formulaRow: string[] = []
          for (const cell of child.children.filter(c => c.local === 'table-cell' || c.local === 'covered-table-cell')) {
            const cellRepeat = Math.min(Number(attrByLocal(cell, 'number-columns-repeated') ?? 1), 256)
            const value = findAll(cell, 'p').map(p => textOf(p)).join('\n')
              || attrByLocal(cell, 'value') || attrByLocal(cell, 'date-value') || ''
            const formula = attrByLocal(cell, 'formula') ?? ''
            for (let i = 0; i < cellRepeat; i++) { row.push(value); formulaRow.push(formula) }
          }
          for (let i = 0; i < repeat; i++) { rows.push([...row]); formulaRows.push([...formulaRow]) }
        } else if (child.local === 'table-header-rows' || child.local === 'table-rows') {
          collectRows(child)
        }
      }
    }
    collectRows(table)
    sheets.push({ name, table: rowsToTable(rows), formulas: normalizeGrid(formulaRows) })
  }
  return sheets
}

// --- DOCX -----------------------------------------------------------------
export interface DocumentBlock {
  kind: 'heading' | 'paragraph' | 'table-row' | 'list-item'
  text: string
  style?: string
  bold: boolean
  italic: boolean
}

export interface ParsedDocument { blocks: DocumentBlock[], lines: string[] }

function paragraphBlock(node: XmlNode): DocumentBlock {
  const style = findFirst(node, 'pStyle')?.attrs['w:val'] ?? attrByLocal(findFirst(node, 'pStyle') ?? node, 'val')
  const runs = findAll(node, 'r')
  const bold = runs.some(run => childByLocal(childByLocal(run, 'rPr') ?? run, 'b') !== undefined
    && attrByLocal(childByLocal(childByLocal(run, 'rPr') ?? run, 'b')!, 'val') !== 'false')
  const italic = runs.some(run => childByLocal(childByLocal(run, 'rPr') ?? run, 'i') !== undefined)
  const text = findAll(node, 't').map(t => t.text).join('')
  const isHeading = !!style && /heading|title/i.test(style)
  const isList = findFirst(node, 'numPr') !== undefined
  return {
    kind: isHeading ? 'heading' : isList ? 'list-item' : 'paragraph',
    text,
    style,
    bold,
    italic,
  }
}

export async function parseDocx(bytes: Uint8Array): Promise<ParsedDocument> {
  const entries = zipEntryMap(readZip(bytes))
  const documentEntry = entries.get('word/document.xml')
  if (!documentEntry) throw new Error('File DOCX thiếu word/document.xml.')
  const root = parseXml(await readZipText(documentEntry))
  const body = findFirst(root, 'body') ?? root
  const blocks: DocumentBlock[] = []
  for (const child of body.children) {
    if (child.local === 'p') {
      const block = paragraphBlock(child)
      if (block.text.trim()) blocks.push(block)
    } else if (child.local === 'tbl') {
      for (const row of child.children.filter(c => c.local === 'tr')) {
        const cells = row.children.filter(c => c.local === 'tc')
          .map(cell => findAll(cell, 'p').map(p => findAll(p, 't').map(t => t.text).join('')).join(' '))
        if (cells.some(cell => cell.trim())) {
          blocks.push({ kind: 'table-row', text: cells.join(' | '), bold: false, italic: false })
        }
      }
    }
  }
  return { blocks, lines: blocks.map(block => block.text) }
}

// --- PPTX -----------------------------------------------------------------
export interface ParsedSlides { slides: { index: number, lines: string[] }[] }

export async function parsePptx(bytes: Uint8Array): Promise<ParsedSlides> {
  const entries = readZip(bytes)
    .filter(entry => /^ppt\/slides\/slide\d+\.xml$/.test(entry.path))
    .sort((a, b) => Number(a.path.match(/(\d+)/)![1]) - Number(b.path.match(/(\d+)/)![1]))
  if (!entries.length) throw new Error('File PPTX không có slide nào đọc được.')
  const slides: ParsedSlides['slides'] = []
  for (const [index, entry] of entries.entries()) {
    const root = parseXml(await readZipText(entry))
    const lines = findAll(root, 'p')
      .map(p => findAll(p, 't').map(t => t.text).join(''))
      .filter(line => line.trim())
    slides.push({ index: index + 1, lines })
  }
  return { slides }
}

// --- XLS (OLE2 + BIFF8) ----------------------------------------------------
function readOleStream(bytes: Uint8Array, wanted: string[]): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(0, true) !== 0xe011cfd0) throw new Error('File XLS không phải OLE2 hợp lệ.')
  const sectorSize = 1 << view.getUint16(30, true)
  const miniSectorSize = 1 << view.getUint16(32, true)
  const numFat = view.getUint32(44, true)
  const firstDir = view.getInt32(48, true)
  const miniCutoff = view.getUint32(56, true)
  const firstMiniFat = view.getInt32(60, true)
  const firstDifat = view.getInt32(68, true)
  const sector = (id: number) => bytes.subarray(512 + id * sectorSize, 512 + (id + 1) * sectorSize)
  const difat: number[] = []
  for (let i = 0; i < 109; i++) {
    const id = view.getInt32(76 + i * 4, true)
    if (id >= 0) difat.push(id)
  }
  let difatSector = firstDifat
  while (difatSector >= 0 && difat.length < numFat + 109) {
    const data = sector(difatSector)
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
    for (let i = 0; i < sectorSize / 4 - 1; i++) {
      const id = dv.getInt32(i * 4, true)
      if (id >= 0) difat.push(id)
    }
    difatSector = dv.getInt32(sectorSize - 4, true)
  }
  const fat: number[] = []
  for (const fatSector of difat.slice(0, numFat || difat.length)) {
    const data = sector(fatSector)
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
    for (let i = 0; i < sectorSize / 4; i++) fat.push(dv.getInt32(i * 4, true))
  }
  const chain = (start: number, table: number[], read: (id: number) => Uint8Array): Uint8Array => {
    const parts: Uint8Array[] = []
    let id = start
    const seen = new Set<number>()
    while (id >= 0 && !seen.has(id)) {
      seen.add(id)
      parts.push(read(id))
      id = table[id] ?? -2
    }
    const total = parts.reduce((sum, part) => sum + part.length, 0)
    const out = new Uint8Array(total)
    let at = 0
    for (const part of parts) { out.set(part, at); at += part.length }
    return out
  }
  const dirBytes = chain(firstDir, fat, sector)
  interface DirEntry { name: string, type: number, start: number, size: number }
  const dirs: DirEntry[] = []
  for (let at = 0; at + 128 <= dirBytes.length; at += 128) {
    const dv = new DataView(dirBytes.buffer, dirBytes.byteOffset + at, 128)
    const nameLen = dv.getUint16(64, true)
    if (nameLen < 2) continue
    const name = new TextDecoder('utf-16le').decode(dirBytes.subarray(at, at + nameLen - 2))
    dirs.push({ name, type: dirBytes[at + 66]!, start: dv.getInt32(116, true), size: dv.getUint32(120, true) })
  }
  const root = dirs.find(d => d.type === 5)
  const miniStream = root ? chain(root.start, fat, sector).subarray(0, root.size) : new Uint8Array()
  const miniFatBytes = firstMiniFat >= 0 ? chain(firstMiniFat, fat, sector) : new Uint8Array()
  const miniFat: number[] = []
  {
    const dv = new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset, miniFatBytes.byteLength)
    for (let i = 0; i + 4 <= miniFatBytes.length; i += 4) miniFat.push(dv.getInt32(i, true))
  }
  const entry = dirs.find(d => wanted.includes(d.name))
  if (!entry) throw new Error('File XLS thiếu stream Workbook.')
  if (entry.size < miniCutoff && miniFat.length) {
    return chain(entry.start, miniFat, id => miniStream.subarray(id * miniSectorSize, (id + 1) * miniSectorSize))
      .subarray(0, entry.size)
  }
  return chain(entry.start, fat, sector).subarray(0, entry.size)
}

function decodeBiffString(data: Uint8Array, offset: number, charCount: number): { text: string, next: number } {
  const flags = data[offset]!
  const is16 = (flags & 0x01) !== 0
  const hasRich = (flags & 0x08) !== 0
  const hasExt = (flags & 0x04) !== 0
  let at = offset + 1
  let richRuns = 0
  let extSize = 0
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (hasRich) { richRuns = dv.getUint16(at, true); at += 2 }
  if (hasExt) { extSize = dv.getInt32(at, true); at += 4 }
  const byteLen = charCount * (is16 ? 2 : 1)
  const text = new TextDecoder(is16 ? 'utf-16le' : 'windows-1252').decode(data.subarray(at, at + byteLen))
  at += byteLen + richRuns * 4 + extSize
  return { text, next: at }
}

export function parseXls(bytes: Uint8Array): SheetData[] {
  const stream = readOleStream(bytes, ['Workbook', 'Book'])
  const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength)
  interface Record { type: number, data: Uint8Array, offset: number }
  const records: Record[] = []
  for (let at = 0; at + 4 <= stream.length;) {
    const type = view.getUint16(at, true)
    const length = view.getUint16(at + 2, true)
    records.push({ type, data: stream.subarray(at + 4, at + 4 + length), offset: at })
    at += 4 + length
  }
  const sharedStrings: string[] = []
  const sheetDefs: { name: string, offset: number }[] = []
  for (const record of records) {
    if (record.type === 0x0085) { // BOUNDSHEET
      const dv = new DataView(record.data.buffer, record.data.byteOffset, record.data.byteLength)
      const offset = dv.getUint32(0, true)
      const nameLen = record.data[6]!
      const { text } = decodeBiffString(record.data, 7, nameLen)
      sheetDefs.push({ name: text, offset })
    } else if (record.type === 0x00fc) { // SST (+ CONTINUE records are rare in small files)
      const dv = new DataView(record.data.buffer, record.data.byteOffset, record.data.byteLength)
      const unique = dv.getUint32(4, true)
      let at = 8
      for (let i = 0; i < unique && at + 3 <= record.data.length; i++) {
        const charCount = dv.getUint16(at, true)
        const decoded = decodeBiffString(record.data, at + 2, charCount)
        sharedStrings.push(decoded.text)
        at = decoded.next
      }
    }
  }
  if (!sheetDefs.length) throw new Error('File XLS không có sheet nào đọc được.')
  const sheets: SheetData[] = []
  for (const [index, def] of sheetDefs.entries()) {
    const end = sheetDefs[index + 1]?.offset ?? stream.length
    const rows: string[][] = []
    const setCell = (row: number, col: number, value: string) => {
      while (rows.length <= row) rows.push([])
      while (rows[row]!.length <= col) rows[row]!.push('')
      rows[row]![col] = value
    }
    for (const record of records) {
      if (record.offset < def.offset || record.offset >= end) continue
      const dv = new DataView(record.data.buffer, record.data.byteOffset, record.data.byteLength)
      if (record.type === 0x00fd) { // LABELSST
        setCell(dv.getUint16(0, true), dv.getUint16(2, true), sharedStrings[dv.getUint32(6, true)] ?? '')
      } else if (record.type === 0x0203) { // NUMBER
        setCell(dv.getUint16(0, true), dv.getUint16(2, true), String(dv.getFloat64(6, true)))
      } else if (record.type === 0x027e) { // RK
        const rk = dv.getInt32(6, true)
        let value = (rk & 0x02) ? (rk >> 2) : (() => {
          const buffer = new ArrayBuffer(8)
          const bits = new DataView(buffer)
          bits.setInt32(4, rk & ~0x03, true)
          return bits.getFloat64(0, true)
        })()
        if (rk & 0x01) value /= 100
        setCell(dv.getUint16(0, true), dv.getUint16(2, true), String(value))
      } else if (record.type === 0x00bd) { // MULRK
        const row = dv.getUint16(0, true)
        const firstCol = dv.getUint16(2, true)
        const lastCol = dv.getUint16(record.data.length - 2, true)
        for (let col = firstCol; col <= lastCol; col++) {
          const at = 4 + (col - firstCol) * 6
          const rk = dv.getInt32(at + 2, true)
          let value = (rk & 0x02) ? (rk >> 2) : (() => {
            const buffer = new ArrayBuffer(8)
            const bits = new DataView(buffer)
            bits.setInt32(4, rk & ~0x03, true)
            return bits.getFloat64(0, true)
          })()
          if (rk & 0x01) value /= 100
          setCell(row, col, String(value))
        }
      } else if (record.type === 0x0204) { // LABEL
        const charCount = dv.getUint16(6, true)
        const { text } = decodeBiffString(record.data, 8, charCount)
        setCell(dv.getUint16(0, true), dv.getUint16(2, true), text)
      } else if (record.type === 0x0006) { // FORMULA (cached result)
        const result = dv.getFloat64(6, true)
        if (Number.isFinite(result)) setCell(dv.getUint16(0, true), dv.getUint16(2, true), String(result))
      } else if (record.type === 0x0205) { // BOOLERR
        setCell(dv.getUint16(0, true), dv.getUint16(2, true), record.data[6] ? 'TRUE' : 'FALSE')
      }
    }
    sheets.push({ name: def.name, table: rowsToTable(rows) })
  }
  return sheets
}

export async function parseWorkbook(bytes: Uint8Array, extension: string): Promise<SheetData[]> {
  const ext = extension.toLowerCase().replace(/^\./, '')
  if (ext === 'xlsx' || ext === 'xlsm') return parseXlsx(bytes)
  if (ext === 'ods') return parseOds(bytes)
  if (ext === 'xls') return parseXls(bytes)
  throw new Error(`Định dạng bảng tính .${ext} chưa hỗ trợ.`)
}
