// Semantic diff for JSON / YAML / XML (features #27, #28).
// Written in-house instead of jsondiffpatch: the change list is a flat
// path-addressed array the UI and reports share, and it keeps the lazy
// chunk small. Key order never matters; array order does.
import { parseXml } from './xml.ts'
import type { XmlNode } from './xml.ts'

export interface StructuredChange {
  path: string
  type: 'added' | 'removed' | 'changed'
  left?: unknown
  right?: unknown
}

export interface StructuredDiffResult {
  changes: StructuredChange[]
  stats: { added: number, removed: number, changed: number }
  leftCanonical: string
  rightCanonical: string
}

const MAX_NODES = 500_000
const MAX_DEPTH = 200

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`JSON không hợp lệ: ${error instanceof Error ? error.message : String(error)}`)
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function canonicalJson(value: unknown): string {
  const sort = (input: unknown, depth: number): unknown => {
    if (depth > MAX_DEPTH) throw new Error('Cấu trúc lồng nhau quá sâu.')
    if (Array.isArray(input)) return input.map(item => sort(item, depth + 1))
    if (isPlainObject(input)) {
      const out: Record<string, unknown> = {}
      for (const key of Object.keys(input).sort()) out[key] = sort(input[key], depth + 1)
      return out
    }
    return input
  }
  return JSON.stringify(sort(value, 0), null, 2)
}

function formatPath(segments: (string | number)[]): string {
  let out = '$'
  for (const segment of segments) {
    out += typeof segment === 'number' ? `[${segment}]` : `.${segment}`
  }
  return out
}

export function diffValues(left: unknown, right: unknown): StructuredChange[] {
  const changes: StructuredChange[] = []
  let nodes = 0
  const walk = (a: unknown, b: unknown, path: (string | number)[], depth: number) => {
    if (++nodes > MAX_NODES) throw new Error('Tài liệu có quá nhiều nút để so sánh trên web.')
    if (depth > MAX_DEPTH) throw new Error('Cấu trúc lồng nhau quá sâu.')
    if (Object.is(a, b)) return
    if (Array.isArray(a) && Array.isArray(b)) {
      const shared = Math.min(a.length, b.length)
      for (let i = 0; i < shared; i++) walk(a[i], b[i], [...path, i], depth + 1)
      for (let i = shared; i < a.length; i++) {
        changes.push({ path: formatPath([...path, i]), type: 'removed', left: a[i] })
      }
      for (let i = shared; i < b.length; i++) {
        changes.push({ path: formatPath([...path, i]), type: 'added', right: b[i] })
      }
      return
    }
    if (isPlainObject(a) && isPlainObject(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)])
      for (const key of [...keys].sort()) {
        if (!(key in a)) changes.push({ path: formatPath([...path, key]), type: 'added', right: b[key] })
        else if (!(key in b)) changes.push({ path: formatPath([...path, key]), type: 'removed', left: a[key] })
        else walk(a[key], b[key], [...path, key], depth + 1)
      }
      return
    }
    changes.push({ path: formatPath(path), type: 'changed', left: a, right: b })
  }
  walk(left, right, [], 0)
  return changes
}

export function diffStructured(left: unknown, right: unknown): StructuredDiffResult {
  const changes = diffValues(left, right)
  return {
    changes,
    stats: {
      added: changes.filter(c => c.type === 'added').length,
      removed: changes.filter(c => c.type === 'removed').length,
      changed: changes.filter(c => c.type === 'changed').length,
    },
    leftCanonical: canonicalJson(left),
    rightCanonical: canonicalJson(right),
  }
}

// --- YAML subset parser -------------------------------------------------
// Supports block mappings/sequences, flow scalars, quoted strings,
// comments and multi-line literals (| >). Anchors/aliases/tags are
// rejected loudly instead of being silently misread.
function parseYamlScalar(raw: string): unknown {
  const value = raw.trim()
  if (value === '' || value === '~' || /^null$/i.test(value)) return null
  if (/^(true|false)$/i.test(value)) return value.toLowerCase() === 'true'
  if (/^-?\d+$/.test(value)) return Number(value)
  if (/^-?(\d+\.\d*|\.\d+)([eE][+-]?\d+)?$/.test(value) || /^-?\d+[eE][+-]?\d+$/.test(value)) return Number(value)
  if (value.startsWith('"') && value.endsWith('"')) {
    try { return JSON.parse(value) } catch { return value.slice(1, -1) }
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'")
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim()
    return inner === '' ? [] : splitFlow(inner).map(parseYamlScalar)
  }
  if (value.startsWith('{') && value.endsWith('}')) {
    const inner = value.slice(1, -1).trim()
    const out: Record<string, unknown> = {}
    if (inner) {
      for (const pair of splitFlow(inner)) {
        const at = pair.indexOf(':')
        if (at < 0) throw new Error(`YAML flow mapping không hợp lệ: ${pair}`)
        out[String(parseYamlScalar(pair.slice(0, at)))] = parseYamlScalar(pair.slice(at + 1))
      }
    }
    return out
  }
  return value
}

function splitFlow(inner: string): string[] {
  const parts: string[] = []
  let depth = 0
  let quote = ''
  let current = ''
  for (const char of inner) {
    if (quote) {
      current += char
      if (char === quote) quote = ''
      continue
    }
    if (char === '"' || char === "'") { quote = char; current += char; continue }
    if (char === '[' || char === '{') depth++
    if (char === ']' || char === '}') depth--
    if (char === ',' && depth === 0) { parts.push(current.trim()); current = ''; continue }
    current += char
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

interface YamlLine { indent: number, content: string, lineNo: number }

export function parseYaml(text: string): unknown {
  if (/^\s*[^#\n]*[&*][A-Za-z0-9_-]+/m.test(text) || /!![A-Za-z]/.test(text)) {
    throw new Error('YAML anchor/alias/tag chưa được hỗ trợ; hãy mở rộng (expand) tài liệu trước khi so sánh.')
  }
  const rawLines = text.replace(/\r\n/g, '\n').split('\n')
  const lines: YamlLine[] = []
  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i]!
    if (raw.includes('\t')) throw new Error(`YAML dòng ${i + 1}: tab không hợp lệ để thụt lề.`)
    const stripped = raw.replace(/\s+#.*$/, '')
    if (!stripped.trim() || stripped.trim() === '---' || stripped.trim() === '...') continue
    lines.push({ indent: stripped.length - stripped.trimStart().length, content: stripped.trim(), lineNo: i + 1 })
  }
  if (!lines.length) return null
  let pos = 0

  const parseBlock = (indent: number): unknown => {
    const first = lines[pos]
    if (!first || first.indent < indent) return null
    if (first.content.startsWith('- ') || first.content === '-') {
      const list: unknown[] = []
      while (pos < lines.length && lines[pos]!.indent === indent
        && (lines[pos]!.content.startsWith('- ') || lines[pos]!.content === '-')) {
        const rest = lines[pos]!.content.slice(1).trim()
        const lineNo = lines[pos]!.lineNo
        pos++
        if (rest === '') {
          list.push(pos < lines.length && lines[pos]!.indent > indent ? parseBlock(lines[pos]!.indent) : null)
        } else if (/^[^:\s][^:]*:(\s|$)/.test(rest) && !rest.startsWith('"') && !rest.startsWith("'")) {
          // Inline first key of a mapping inside a sequence item.
          const itemIndent = indent + 2
          lines.splice(pos, 0, { indent: itemIndent, content: rest, lineNo })
          list.push(parseBlock(itemIndent))
        } else {
          list.push(parseYamlScalar(rest))
        }
      }
      return list
    }
    if (/^[^:\s][^:]*:(\s|$)/.test(first.content) || /^"[^"]+":/.test(first.content) || /^'[^']+':/.test(first.content)) {
      const map: Record<string, unknown> = {}
      while (pos < lines.length && lines[pos]!.indent === indent) {
        const { content, lineNo } = lines[pos]!
        const match = content.match(/^(?:"([^"]+)"|'([^']+)'|([^:]+?)):(?:\s+(.*))?$/)
        if (!match) throw new Error(`YAML dòng ${lineNo}: không đọc được cặp khoá/giá trị.`)
        const key = (match[1] ?? match[2] ?? match[3]!).trim()
        const inline = match[4]
        pos++
        if (inline === '|' || inline === '>' || inline === '|-' || inline === '>-') {
          const block: string[] = []
          const blockIndent = pos < lines.length ? lines[pos]!.indent : indent + 1
          while (pos < lines.length && lines[pos]!.indent >= blockIndent) {
            block.push(' '.repeat(lines[pos]!.indent - blockIndent) + lines[pos]!.content)
            pos++
          }
          map[key] = inline.startsWith('>') ? block.join(' ') : block.join('\n')
        } else if (inline !== undefined && inline !== '') {
          map[key] = parseYamlScalar(inline)
        } else if (pos < lines.length && lines[pos]!.indent > indent) {
          map[key] = parseBlock(lines[pos]!.indent)
        } else if (pos < lines.length && lines[pos]!.indent === indent && lines[pos]!.content.startsWith('- ')) {
          map[key] = parseBlock(indent)
        } else {
          map[key] = null
        }
      }
      return map
    }
    pos++
    return parseYamlScalar(first.content)
  }

  const value = parseBlock(lines[0]!.indent)
  if (pos < lines.length) throw new Error(`YAML dòng ${lines[pos]!.lineNo}: thụt lề không nhất quán.`)
  return value
}

// --- XML to value --------------------------------------------------------
function xmlToValue(node: XmlNode): unknown {
  const text = node.text.trim()
  if (!node.children.length && !Object.keys(node.attrs).length) return text
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node.attrs)) out[`@${key}`] = value
  for (const child of node.children) {
    const value = xmlToValue(child)
    if (child.local in out) {
      const existing = out[child.local]
      out[child.local] = Array.isArray(existing) ? [...existing, value] : [existing, value]
    } else {
      out[child.local] = value
    }
  }
  if (text) out['#text'] = text
  return out
}

export function parseXmlValue(text: string): unknown {
  const root = parseXml(text)
  return { [root.local]: xmlToValue(root) }
}

/** Canonical text for structural compare: parse, then sorted-key JSON. */
export function canonicalStructuredText(
  kind: 'json' | 'yaml' | 'xml',
  text: string,
): string {
  const parse = kind === 'json' ? parseJson : kind === 'yaml' ? parseYaml : parseXmlValue
  return canonicalJson(parse(text))
}

export function diffStructuredText(
  kind: 'json' | 'yaml' | 'xml',
  leftText: string,
  rightText: string,
): StructuredDiffResult {
  const parse = kind === 'json' ? parseJson : kind === 'yaml' ? parseYaml : parseXmlValue
  return diffStructured(parse(leftText), parse(rightText))
}
