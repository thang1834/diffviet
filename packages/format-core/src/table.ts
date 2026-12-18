// CSV/TSV + spreadsheet table diff (features #29, #30).
// Own RFC 4180 parser instead of PapaParse: same behaviour for quoted
// fields/delimiter sniffing, no extra lazy chunk weight.
export interface TableData {
  headers: string[]
  rows: string[][]
}

export interface CellChange { column: string, left: string, right: string }

export interface RowChange {
  type: 'added' | 'removed' | 'changed'
  key: string
  left?: string[]
  right?: string[]
  cells: CellChange[]
}

export interface TableDiffResult {
  headers: string[]
  changes: RowChange[]
  stats: { added: number, removed: number, changed: number, unchanged: number }
  keyColumn: string | null
}

export function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r\n|\n|\r/, 1)[0] ?? ''
  const candidates = [',', ';', '\t', '|']
  let best = ','
  let bestCount = -1
  for (const candidate of candidates) {
    const count = firstLine.split(candidate).length - 1
    if (count > bestCount) { best = candidate; bestCount = count }
  }
  return best
}

export function parseCsv(text: string, delimiter?: string): TableData {
  const delim = delimiter ?? detectDelimiter(text)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  const source = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') { field += '"'; i++ }
        else inQuotes = false
      } else field += char
      continue
    }
    if (char === '"' && field === '') { inQuotes = true; continue }
    if (char === delim) { row.push(field); field = ''; continue }
    if (char === '\r' || char === '\n') {
      if (char === '\r' && source[i + 1] === '\n') i++
      row.push(field); field = ''
      rows.push(row); row = []
      continue
    }
    field += char
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  const cleaned = rows.filter(r => r.length > 1 || (r[0] ?? '').trim() !== '')
  if (!cleaned.length) return { headers: [], rows: [] }
  const width = Math.max(...cleaned.map(r => r.length))
  const normalized = cleaned.map(r => [...r, ...Array<string>(width - r.length).fill('')])
  return { headers: normalized[0]!, rows: normalized.slice(1) }
}

export function diffTable(left: TableData, right: TableData, keyColumn?: string | null): TableDiffResult {
  const headers = [...new Set([...left.headers, ...right.headers])]
  const align = (table: TableData) => table.rows.map(row => headers.map(h => {
    const at = table.headers.indexOf(h)
    return at < 0 ? '' : (row[at] ?? '')
  }))
  const leftRows = align(left)
  const rightRows = align(right)
  const key = keyColumn && headers.includes(keyColumn) ? keyColumn : null
  const keyIndex = key ? headers.indexOf(key) : -1
  const changes: RowChange[] = []
  let unchanged = 0

  const cellChanges = (a: string[], b: string[]): CellChange[] =>
    headers.flatMap((column, i) => a[i] === b[i] ? [] : [{ column, left: a[i] ?? '', right: b[i] ?? '' }])

  if (key) {
    const leftByKey = new Map<string, string[]>()
    const rightByKey = new Map<string, string[]>()
    for (const row of leftRows) leftByKey.set(row[keyIndex] ?? '', row)
    for (const row of rightRows) rightByKey.set(row[keyIndex] ?? '', row)
    for (const [rowKey, leftRow] of leftByKey) {
      const rightRow = rightByKey.get(rowKey)
      if (!rightRow) changes.push({ type: 'removed', key: rowKey, left: leftRow, cells: [] })
      else {
        const cells = cellChanges(leftRow, rightRow)
        if (cells.length) changes.push({ type: 'changed', key: rowKey, left: leftRow, right: rightRow, cells })
        else unchanged++
      }
    }
    for (const [rowKey, rightRow] of rightByKey) {
      if (!leftByKey.has(rowKey)) changes.push({ type: 'added', key: rowKey, right: rightRow, cells: [] })
    }
  } else {
    const shared = Math.min(leftRows.length, rightRows.length)
    for (let i = 0; i < shared; i++) {
      const cells = cellChanges(leftRows[i]!, rightRows[i]!)
      if (cells.length) {
        changes.push({ type: 'changed', key: `#${i + 1}`, left: leftRows[i], right: rightRows[i], cells })
      } else unchanged++
    }
    for (let i = shared; i < leftRows.length; i++) {
      changes.push({ type: 'removed', key: `#${i + 1}`, left: leftRows[i], cells: [] })
    }
    for (let i = shared; i < rightRows.length; i++) {
      changes.push({ type: 'added', key: `#${i + 1}`, right: rightRows[i], cells: [] })
    }
  }

  return {
    headers,
    changes,
    stats: {
      added: changes.filter(c => c.type === 'added').length,
      removed: changes.filter(c => c.type === 'removed').length,
      changed: changes.filter(c => c.type === 'changed').length,
      unchanged,
    },
    keyColumn: key,
  }
}

// --- Workbook (sheet) diff ----------------------------------------------
export interface SheetData {
  name: string
  table: TableData
  /** Formula grid aligned with [headers, ...rows]; '' where no formula. */
  formulas?: string[][]
}

export interface WorkbookDiffResult {
  sheets: { name: string, status: 'added' | 'removed' | 'compared', diff?: TableDiffResult }[]
  stats: { added: number, removed: number, changed: number, unchanged: number }
}

export function diffWorkbook(left: SheetData[], right: SheetData[], keyColumn?: string | null): WorkbookDiffResult {
  const rightByName = new Map(right.map(sheet => [sheet.name, sheet]))
  const sheets: WorkbookDiffResult['sheets'] = []
  const stats = { added: 0, removed: 0, changed: 0, unchanged: 0 }
  for (const sheet of left) {
    const counterpart = rightByName.get(sheet.name)
    if (!counterpart) {
      sheets.push({ name: sheet.name, status: 'removed' })
      stats.removed += sheet.table.rows.length
      continue
    }
    const diff = diffTable(sheet.table, counterpart.table, keyColumn)
    sheets.push({ name: sheet.name, status: 'compared', diff })
    stats.added += diff.stats.added
    stats.removed += diff.stats.removed
    stats.changed += diff.stats.changed
    stats.unchanged += diff.stats.unchanged
  }
  for (const sheet of right) {
    if (!left.some(s => s.name === sheet.name)) {
      sheets.push({ name: sheet.name, status: 'added' })
      stats.added += sheet.table.rows.length
    }
  }
  return { sheets, stats }
}
