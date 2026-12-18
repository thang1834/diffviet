// Công cụ chuyển đổi dữ liệu & văn bản — tự viết sạch (clean-room),
// chỉ lấy ý tưởng tính năng, không sao chép mã nguồn IT-Tools (GPL-3.0).
// Tái sử dụng parser JSON/YAML/XML sẵn có của format-core; các bộ
// chuyển đổi còn lại (TOML, YAML/XML serializer, Markdown, màu...) tự viết
// theo tập con hợp lý: object lồng nhau, mảng, số, boolean, null, chuỗi.
import { parseJson, parseXmlValue, parseYaml } from '@diffviet/format-core/structured'
import { enc, esc } from './types.ts'
import type { ItTool, ToolField } from './types.ts'

const DATA = 'Chuyển đổi dữ liệu'
const TEXT = 'Văn bản'

const ta = (label: string, placeholder = ''): ToolField =>
  ({ key: 'input', label, type: 'textarea', placeholder })
const sel = (key: string, label: string, options: [string, string][], def?: string): ToolField =>
  ({ key, label, type: 'select', options: options.map(([value, l]) => ({ value, label: l })), default: def ?? options[0]![0] })
const chk = (key: string, label: string, def = false): ToolField =>
  ({ key, label, type: 'checkbox', default: def ? 'true' : '' })
const on = (v: Record<string, string>, key: string) => ['true', '1', 'on', 'yes'].includes(v[key] ?? '')
const need = (v: Record<string, string>, what = 'nội dung'): string => {
  const s = v.input ?? ''
  if (!s.trim()) throw new Error(`Hãy nhập ${what} trước.`)
  return s
}
const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x)
const stripAccents = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')

// ---------------------------------------------------------------------------
// YAML serializer (tập con): map/list lồng nhau, scalar có trích dẫn khi cần.
// ---------------------------------------------------------------------------
function yamlScalar(x: unknown): string {
  if (x === null || x === undefined) return 'null'
  if (typeof x === 'boolean' || typeof x === 'number') return String(x)
  const s = String(x)
  const needQuote = s === '' || s !== s.trim()
    || /[:#[\]{}&*!|>'"%@`,]/.test(s) || /^[-?:]/.test(s)
    || /^(true|false|null|~)$/i.test(s) || /^-?[\d.]+([eE][+-]?\d+)?$/.test(s)
    || s.includes('\n')
  return needQuote ? JSON.stringify(s) : s
}
function toYaml(value: unknown, indent = 0): string {
  const pad = ' '.repeat(indent)
  if (Array.isArray(value)) {
    if (!value.length) return '[]'
    return value.map((item) => {
      if (isObj(item) || Array.isArray(item)) {
        const body = toYaml(item, indent + 2)
        return `${pad}- ${body.slice(indent + 2)}`
      }
      return `${pad}- ${yamlScalar(item)}`
    }).join('\n')
  }
  if (isObj(value)) {
    const entries = Object.entries(value)
    if (!entries.length) return '{}'
    return entries.map(([k, val]) => {
      const key = /^[A-Za-z0-9_-]+$/.test(k) ? k : JSON.stringify(k)
      if (isObj(val) && Object.keys(val).length) return `${pad}${key}:\n${toYaml(val, indent + 2)}`
      if (Array.isArray(val) && val.length) return `${pad}${key}:\n${toYaml(val, indent + 2)}`
      if (Array.isArray(val)) return `${pad}${key}: []`
      if (isObj(val)) return `${pad}${key}: {}`
      return `${pad}${key}: ${yamlScalar(val)}`
    }).join('\n')
  }
  return pad + yamlScalar(value)
}

// ---------------------------------------------------------------------------
// TOML: parser + serializer tập con (bảng, mảng bảng, khoá chấm, mảng lồng,
// inline table, chuỗi basic/literal nhiều dòng, số nguyên/thực, bool,
// datetime giữ nguyên dạng chuỗi).
// ---------------------------------------------------------------------------
function parseToml(source: string): Record<string, unknown> {
  const root: Record<string, unknown> = {}
  let current: Record<string, unknown> = root
  let i = 0
  const n = source.length
  const err = (msg: string) => new Error(`TOML không hợp lệ (vị trí ${i}): ${msg}`)
  const skipWsComments = (newlines: boolean) => {
    for (;;) {
      while (i < n && (source[i] === ' ' || source[i] === '\t' || (newlines && (source[i] === '\n' || source[i] === '\r')))) i++
      if (source[i] === '#') { while (i < n && source[i] !== '\n') i++; continue }
      break
    }
  }
  const parseKeyPart = (): string => {
    skipWsComments(false)
    const c = source[i]
    if (c === '"' || c === '\'') {
      const end = source.indexOf(c, i + 1)
      if (end < 0) throw err('chuỗi khoá chưa đóng')
      const raw = source.slice(i, end + 1); i = end + 1
      return c === '"' ? JSON.parse(raw) as string : raw.slice(1, -1)
    }
    const m = /^[A-Za-z0-9_-]+/.exec(source.slice(i))
    if (!m) throw err('thiếu tên khoá')
    i += m[0].length
    return m[0]
  }
  const parseKey = (): string[] => {
    const parts = [parseKeyPart()]
    for (;;) {
      skipWsComments(false)
      if (source[i] !== '.') break
      i++; parts.push(parseKeyPart())
    }
    return parts
  }
  const parseValue = (): unknown => {
    skipWsComments(false)
    const rest = source.slice(i)
    if (rest.startsWith('"""') || rest.startsWith('\'\'\'')) {
      const q = rest.slice(0, 3)
      const end = source.indexOf(q, i + 3)
      if (end < 0) throw err('chuỗi nhiều dòng chưa đóng')
      let body = source.slice(i + 3, end); i = end + 3
      if (body.startsWith('\n')) body = body.slice(1)
      if (q === '"""') {
        try { return JSON.parse(`"${body.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`) as string }
        catch { return body }
      }
      return body
    }
    const c = source[i]
    if (c === '"') {
      let j = i + 1
      while (j < n && source[j] !== '"') { if (source[j] === '\\') j++; j++ }
      if (j >= n) throw err('chuỗi chưa đóng')
      const raw = source.slice(i, j + 1); i = j + 1
      try { return JSON.parse(raw) as string } catch { throw err('chuỗi escape không hợp lệ') }
    }
    if (c === '\'') {
      const end = source.indexOf('\'', i + 1)
      if (end < 0) throw err('chuỗi literal chưa đóng')
      const s = source.slice(i + 1, end); i = end + 1; return s
    }
    if (c === '[') {
      i++; const arr: unknown[] = []
      for (;;) {
        skipWsComments(true)
        if (source[i] === ']') { i++; break }
        arr.push(parseValue())
        skipWsComments(true)
        if (source[i] === ',') { i++; continue }
        if (source[i] === ']') { i++; break }
        throw err('thiếu dấu phẩy trong mảng')
      }
      return arr
    }
    if (c === '{') {
      i++; const obj: Record<string, unknown> = {}
      for (;;) {
        skipWsComments(false)
        if (source[i] === '}') { i++; break }
        const keys = parseKey()
        skipWsComments(false)
        if (source[i] !== '=') throw err('thiếu dấu = trong inline table')
        i++
        assign(obj, keys, parseValue())
        skipWsComments(false)
        if (source[i] === ',') { i++; continue }
        if (source[i] === '}') { i++; break }
        throw err('thiếu dấu phẩy trong inline table')
      }
      return obj
    }
    const m = /^[^\s,\]}#]+/.exec(rest)
    if (!m) throw err('thiếu giá trị')
    const tok = m[0]; i += tok.length
    if (tok === 'true') return true
    if (tok === 'false') return false
    const clean = tok.replace(/_/g, '')
    if (/^[+-]?0x[0-9a-fA-F]+$/.test(clean)) return parseInt(clean, 16)
    if (/^[+-]?0o[0-7]+$/.test(clean)) return parseInt(clean.replace('0o', ''), 8)
    if (/^[+-]?0b[01]+$/.test(clean)) return parseInt(clean.replace('0b', ''), 2)
    if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(clean) || /^[+-]?(inf|nan)$/.test(clean)) {
      return clean.includes('inf') ? (clean.startsWith('-') ? -Infinity : Infinity)
        : clean.includes('nan') ? NaN : Number(clean)
    }
    // Datetime / ngày / giờ: giữ nguyên dạng chuỗi.
    if (/^\d{4}-\d{2}-\d{2}([Tt ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/.test(tok)
      || /^\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(tok)) return tok
    throw err(`giá trị không nhận diện được: ${tok}`)
  }
  const assign = (target: Record<string, unknown>, keys: string[], value: unknown) => {
    let node = target
    for (const k of keys.slice(0, -1)) {
      if (!isObj(node[k])) node[k] = {}
      node = node[k] as Record<string, unknown>
    }
    node[keys[keys.length - 1]!] = value
  }
  const ensureTable = (keys: string[]): Record<string, unknown> => {
    let node: Record<string, unknown> = root
    for (const k of keys) {
      const next = node[k]
      if (Array.isArray(next)) node = next[next.length - 1] as Record<string, unknown>
      else if (isObj(next)) node = next
      else { const created: Record<string, unknown> = {}; node[k] = created; node = created }
    }
    return node
  }
  for (;;) {
    skipWsComments(true)
    if (i >= n) break
    if (source[i] === '[') {
      const arrayTable = source[i + 1] === '['
      i += arrayTable ? 2 : 1
      const keys = parseKey()
      skipWsComments(false)
      if (arrayTable) {
        if (source[i] !== ']' || source[i + 1] !== ']') throw err('thiếu ]] đóng mảng bảng')
        i += 2
        const parent = ensureTable(keys.slice(0, -1))
        const last = keys[keys.length - 1]!
        if (!Array.isArray(parent[last])) parent[last] = []
        const item: Record<string, unknown> = {}
        ;(parent[last] as unknown[]).push(item)
        current = item
      } else {
        if (source[i] !== ']') throw err('thiếu ] đóng bảng')
        i++
        current = ensureTable(keys)
      }
    } else {
      const keys = parseKey()
      skipWsComments(false)
      if (source[i] !== '=') throw err('thiếu dấu =')
      i++
      assign(current, keys, parseValue())
    }
    skipWsComments(false)
    if (i < n && source[i] !== '\n' && source[i] !== '\r') throw err('ký tự thừa cuối dòng')
  }
  return root
}

function tomlValue(x: unknown): string {
  if (x === null || x === undefined) throw new Error('TOML không có giá trị null — hãy xoá khoá chứa null trước khi chuyển.')
  if (typeof x === 'boolean' || typeof x === 'number') return String(x)
  if (typeof x === 'string') return JSON.stringify(x)
  if (Array.isArray(x)) return `[${x.map(tomlValue).join(', ')}]`
  if (isObj(x)) return `{ ${Object.entries(x).map(([k, v]) => `${tomlKey(k)} = ${tomlValue(v)}`).join(', ')} }`
  return JSON.stringify(String(x))
}
const tomlKey = (k: string) => /^[A-Za-z0-9_-]+$/.test(k) ? k : JSON.stringify(k)
function toToml(value: unknown): string {
  if (!isObj(value)) throw new Error('TOML cần một object ở cấp gốc (bảng khoá–giá trị).')
  const lines: string[] = []
  const emit = (obj: Record<string, unknown>, path: string[]) => {
    const scalars = Object.entries(obj).filter(([, v]) => !isObj(v)
      && !(Array.isArray(v) && v.length > 0 && v.every(isObj)))
    const tables = Object.entries(obj).filter(([, v]) => isObj(v))
    const arrayTables = Object.entries(obj).filter(([, v]) =>
      Array.isArray(v) && v.length > 0 && v.every(isObj))
    if (path.length && (scalars.length || (!tables.length && !arrayTables.length))) {
      if (lines.length) lines.push('')
      lines.push(`[${path.map(tomlKey).join('.')}]`)
    }
    for (const [k, v] of scalars) lines.push(`${tomlKey(k)} = ${tomlValue(v)}`)
    for (const [k, v] of tables) emit(v as Record<string, unknown>, [...path, k])
    for (const [k, v] of arrayTables) {
      for (const item of v as Record<string, unknown>[]) {
        if (lines.length) lines.push('')
        lines.push(`[[${[...path, k].map(tomlKey).join('.')}]]`)
        const subScalars = Object.entries(item).filter(([, sv]) => !isObj(sv)
          && !(Array.isArray(sv) && sv.length > 0 && sv.every(isObj)))
        for (const [sk, sv] of subScalars) lines.push(`${tomlKey(sk)} = ${tomlValue(sv)}`)
        for (const [sk, sv] of Object.entries(item).filter(([, sv]) => isObj(sv))) {
          emit(sv as Record<string, unknown>, [...path, k, sk])
        }
      }
    }
  }
  emit(value, [])
  return lines.join('\n') + '\n'
}

// ---------------------------------------------------------------------------
// XML serializer + formatter (tập con). Khoá "@attr" thành thuộc tính,
// "#text" thành nội dung chữ, mảng thành thẻ lặp lại — khớp quy ước
// parseXmlValue của format-core để chuyển qua lại không mất cấu trúc.
// ---------------------------------------------------------------------------
const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const xmlName = (k: string) => /^[A-Za-z_][\w.-]*$/.test(k) ? k : k.replace(/[^\w.-]/g, '_').replace(/^(\d)/, '_$1')
function valueToXml(tag: string, value: unknown, indent: string, depth: number): string {
  const pad = indent.repeat(depth)
  const name = xmlName(tag)
  if (!isObj(value)) {
    if (value === null || value === undefined) return `${pad}<${name}/>`
    return `${pad}<${name}>${xmlEsc(String(value))}</${name}>`
  }
  const attrs = Object.entries(value).filter(([k]) => k.startsWith('@'))
    .map(([k, v]) => ` ${xmlName(k.slice(1))}="${xmlEsc(String(v)).replace(/"/g, '&quot;')}"`).join('')
  const children = Object.entries(value).filter(([k]) => !k.startsWith('@') && k !== '#text')
  const text = value['#text']
  if (!children.length) {
    return text === undefined || text === ''
      ? `${pad}<${name}${attrs}/>`
      : `${pad}<${name}${attrs}>${xmlEsc(String(text))}</${name}>`
  }
  const inner = children.flatMap(([k, v]) =>
    Array.isArray(v) ? v.map(item => valueToXml(k, item, indent, depth + 1))
      : [valueToXml(k, v, indent, depth + 1)])
  if (text !== undefined && text !== '') inner.unshift(`${indent.repeat(depth + 1)}${xmlEsc(String(text))}`)
  return `${pad}<${name}${attrs}>\n${inner.join('\n')}\n${pad}</${name}>`
}
function formatXml(source: string, indent: string, minify: boolean): string {
  parseXmlValue(source) // kiểm tra tính hợp lệ bằng parser sẵn có
  const tokens = source.match(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/?[^>]+>|[^<]+/g) ?? []
  const lines: string[] = []
  let depth = 0
  for (const raw of tokens) {
    const tok = raw.trim()
    if (!tok) continue
    if (!tok.startsWith('<')) {
      lines.push(indent.repeat(depth) + tok)
    } else if (tok.startsWith('</')) {
      depth = Math.max(0, depth - 1)
      const prev = lines[lines.length - 1]
      // Gộp thẻ đóng vào cùng dòng nếu nội dung chỉ là một dòng chữ.
      if (prev && !prev.trimStart().startsWith('<')) {
        const open = lines[lines.length - 2]
        if (open && /^<[^/!?][^>]*[^/]>$/.test(open.trim())) {
          lines.splice(lines.length - 2, 2, `${open}${prev.trim()}${tok}`)
          continue
        }
      }
      lines.push(indent.repeat(depth) + tok)
    } else if (tok.endsWith('/>') || tok.startsWith('<?') || tok.startsWith('<!')) {
      lines.push(indent.repeat(depth) + tok)
    } else {
      lines.push(indent.repeat(depth) + tok)
      depth++
    }
  }
  return minify ? lines.map(l => l.trim()).join('') : lines.join('\n')
}

// Cây xem cấu trúc (JSON/YAML viewer): <details> lồng nhau, đã escape.
function treeHtml(value: unknown, label: string, open = true): string {
  if (Array.isArray(value)) {
    const items = value.map((v, idx) => treeHtml(v, String(idx), false)).join('')
    return `<details ${open ? 'open' : ''}><summary>${esc(label)} <span>[${value.length}]</span></summary><div style="margin-left:1rem">${items || '<i>mảng rỗng</i>'}</div></details>`
  }
  if (isObj(value)) {
    const keys = Object.keys(value)
    const items = keys.map(k => treeHtml(value[k], k, false)).join('')
    return `<details ${open ? 'open' : ''}><summary>${esc(label)} <span>{${keys.length} khoá}</span></summary><div style="margin-left:1rem">${items || '<i>object rỗng</i>'}</div></details>`
  }
  const shown = typeof value === 'string' ? `"${value}"` : String(value)
  return `<div><b>${esc(label)}</b>: ${esc(shown)}</div>`
}
function statsOf(value: unknown): string {
  let keys = 0, arrays = 0, scalars = 0, depth = 0
  const walk = (x: unknown, d: number) => {
    depth = Math.max(depth, d)
    if (Array.isArray(x)) { arrays++; x.forEach(v => walk(v, d + 1)) }
    else if (isObj(x)) { keys += Object.keys(x).length; Object.values(x).forEach(v => walk(v, d + 1)) }
    else scalars++
  }
  walk(value, 1)
  return `Thống kê: ${keys} khoá, ${arrays} mảng, ${scalars} giá trị lá, độ sâu tối đa ${depth}.`
}

// ---------------------------------------------------------------------------
// Markdown -> HTML (tập con an toàn): escape HTML trước, chỉ cho phép liên
// kết http/https/mailto/tương đối. Hỗ trợ tiêu đề, đậm/nghiêng/gạch, mã
// inline & khối, danh sách, trích dẫn, bảng đơn giản, đường kẻ ngang.
// ---------------------------------------------------------------------------
function mdInline(raw: string): string {
  let s = esc(raw)
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt: string, url: string) =>
    /^(https?:\/\/|\/|\.)/.test(url) ? `<img src="${url}" alt="${alt}">` : m)
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text: string, url: string) =>
    /^(https?:\/\/|mailto:|\/|#|\.)/.test(url) ? `<a href="${url}">${text}</a>` : m)
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
  return s
}
function markdownToHtml(source: string): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let i = 0
  const isTableSep = (l: string) => /^\s*\|?[\s:|-]+\|?\s*$/.test(l) && l.includes('-')
  while (i < lines.length) {
    const line = lines[i]!
    if (!line.trim()) { i++; continue }
    const fence = /^```(\w*)\s*$/.exec(line)
    if (fence) {
      const buf: string[] = []
      i++
      while (i < lines.length && !/^```\s*$/.test(lines[i]!)) buf.push(lines[i++]!)
      i++
      out.push(`<pre><code${fence[1] ? ` class="language-${fence[1]}"` : ''}>${esc(buf.join('\n'))}</code></pre>`)
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) { out.push(`<h${heading[1]!.length}>${mdInline(heading[2]!)}</h${heading[1]!.length}>`); i++; continue }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { out.push('<hr>'); i++; continue }
    if (/^\s*>/.test(line)) {
      const buf: string[] = []
      while (i < lines.length && /^\s*>/.test(lines[i]!)) buf.push(lines[i++]!.replace(/^\s*>\s?/, ''))
      out.push(`<blockquote>\n${markdownToHtml(buf.join('\n'))}\n</blockquote>`)
      continue
    }
    if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]!)) {
      const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
      const head = cells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i]!.includes('|') && lines[i]!.trim()) rows.push(cells(lines[i++]!))
      out.push('<table>\n<thead><tr>' + head.map(c => `<th>${mdInline(c)}</th>`).join('') + '</tr></thead>\n<tbody>\n'
        + rows.map(r => '<tr>' + head.map((_, idx) => `<td>${mdInline(r[idx] ?? '')}</td>`).join('') + '</tr>').join('\n')
        + '\n</tbody>\n</table>')
      continue
    }
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line)
    if (item) {
      const ordered = /\d/.test(item[2]!)
      const items: string[] = []
      while (i < lines.length) {
        const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]!)
        if (!m || /\d/.test(m[2]!) !== ordered) break
        let text = m[3]!
        i++
        // Dòng tiếp nối thụt lề thuộc về mục hiện tại (giữ đơn giản, không lồng sâu).
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]!) && !/^(\s*)([-*+]|\d+[.)])\s+/.test(lines[i]!)) {
          text += ' ' + lines[i++]!.trim()
        }
        const task = /^\[([ xX])\]\s+(.*)$/.exec(text)
        items.push(task
          ? `<li><input type="checkbox" disabled${task[1]!.toLowerCase() === 'x' ? ' checked' : ''}> ${mdInline(task[2]!)}</li>`
          : `<li>${mdInline(text)}</li>`)
      }
      out.push(`<${ordered ? 'ol' : 'ul'}>\n${items.join('\n')}\n</${ordered ? 'ol' : 'ul'}>`)
      continue
    }
    const buf = [line.trim()]
    i++
    while (i < lines.length && lines[i]!.trim()
      && !/^(#{1,6})\s/.test(lines[i]!) && !/^```/.test(lines[i]!)
      && !/^\s*>/.test(lines[i]!) && !/^(\s*)([-*+]|\d+[.)])\s+/.test(lines[i]!)) {
      buf.push(lines[i++]!.trim())
    }
    out.push(`<p>${buf.map(mdInline).join('<br>\n')}</p>`)
  }
  return out.join('\n')
}

// ---------------------------------------------------------------------------
// Màu sắc: phân tích hex/rgb/hsl rồi đổi qua hex, rgb, hsl, hsv, cmyk.
// ---------------------------------------------------------------------------
interface Rgb { r: number, g: number, b: number, a: number }
function parseColor(raw: string): Rgb {
  const s = raw.trim().toLowerCase()
  const hex = /^#?([0-9a-f]{3,8})$/.exec(s)
  if (hex && [3, 4, 6, 8].includes(hex[1]!.length)) {
    let h = hex[1]!
    if (h.length <= 4) h = [...h].map(c => c + c).join('')
    return {
      r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    }
  }
  const rgb = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s)
  if (rgb) {
    const chan = (x: string) => x.endsWith('%') ? Math.round(parseFloat(x) * 2.55) : Math.round(parseFloat(x))
    const alpha = rgb[4] ? (rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4])) : 1
    return { r: chan(rgb[1]!), g: chan(rgb[2]!), b: chan(rgb[3]!), a: alpha }
  }
  const hsl = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s)
  if (hsl) {
    const h = ((parseFloat(hsl[1]!) % 360) + 360) % 360 / 360
    const sat = parseFloat(hsl[2]!) / 100, lig = parseFloat(hsl[3]!) / 100
    const f = (p: number, q: number, t: number) => {
      if (t < 0) t += 1
      if (t > 1) t -= 1
      if (t < 1 / 6) return p + (q - p) * 6 * t
      if (t < 1 / 2) return q
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
      return p
    }
    const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat
    const p = 2 * lig - q
    const alpha = hsl[4] ? (hsl[4].endsWith('%') ? parseFloat(hsl[4]) / 100 : parseFloat(hsl[4])) : 1
    return {
      r: Math.round(f(p, q, h + 1 / 3) * 255), g: Math.round(f(p, q, h) * 255),
      b: Math.round(f(p, q, h - 1 / 3) * 255), a: alpha,
    }
  }
  throw new Error('Không nhận diện được màu. Hãy nhập dạng #3b82f6, rgb(59, 130, 246) hoặc hsl(217, 91%, 60%).')
}
function describeColor({ r, g, b, a }: Rgb): string {
  const hex2 = (x: number) => x.toString(16).padStart(2, '0')
  const hex = `#${hex2(r)}${hex2(g)}${hex2(b)}${a < 1 ? hex2(Math.round(a * 255)) : ''}`
  const rn = r / 255, gn = g / 255, bn = b / 255
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min
  let hue = 0
  if (d) {
    if (max === rn) hue = ((gn - bn) / d) % 6
    else if (max === gn) hue = (bn - rn) / d + 2
    else hue = (rn - gn) / d + 4
    hue = Math.round(((hue * 60) + 360) % 360)
  }
  const lig = (max + min) / 2
  const satHsl = d === 0 ? 0 : d / (1 - Math.abs(2 * lig - 1))
  const satHsv = max === 0 ? 0 : d / max
  const k = 1 - max
  const cmyk = k >= 1 ? [0, 0, 0, 100]
    : [(1 - rn - k) / (1 - k), (1 - gn - k) / (1 - k), (1 - bn - k) / (1 - k), k].map(x => Math.round(x * 100))
  const pct = (x: number) => `${Math.round(x * 100)}%`
  return [
    `HEX:  ${hex}`,
    `RGB:  rgb(${r}, ${g}, ${b})${a < 1 ? `  ·  rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})` : ''}`,
    `HSL:  hsl(${hue}, ${pct(satHsl)}, ${pct(lig)})`,
    `HSV:  hsv(${hue}, ${pct(satHsv)}, ${pct(max)})`,
    `CMYK: cmyk(${cmyk.join('%, ')}%)`,
  ].join('\n')
}

// ---------------------------------------------------------------------------
// SQL prettify (tập con): viết hoa từ khoá, xuống dòng trước mệnh đề chính,
// thụt lề AND/OR; giữ nguyên chuỗi, định danh trích dẫn và chú thích.
// ---------------------------------------------------------------------------
function prettifySql(source: string): string {
  const kept: string[] = []
  const masked = source.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|--[^\n]*|\/\*[\s\S]*?\*\//g, (m) => {
    kept.push(m)
    return `\u0000${kept.length - 1}\u0000`
  })
  const KEYWORDS = ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET',
    'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM', 'CREATE TABLE', 'ALTER TABLE', 'DROP TABLE',
    'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'FULL JOIN', 'CROSS JOIN', 'JOIN', 'ON', 'UNION ALL', 'UNION',
    'AND', 'OR', 'NOT', 'NULL', 'AS', 'DISTINCT', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'IN', 'IS',
    'LIKE', 'BETWEEN', 'EXISTS', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'PRIMARY KEY', 'REFERENCES']
  let s = masked.replace(/\s+/g, ' ').trim()
  for (const kw of KEYWORDS) {
    s = s.replace(new RegExp(`\\b${kw.replace(/ /g, '\\s+')}\\b`, 'gi'), kw)
  }
  const CLAUSES = ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET',
    'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM', 'CREATE TABLE', 'ALTER TABLE', 'DROP TABLE',
    'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'FULL JOIN', 'CROSS JOIN', 'JOIN', 'UNION ALL', 'UNION']
  for (const clause of CLAUSES) s = s.split(` ${clause} `).join(`\n${clause} `)
  s = s.replace(/ (AND|OR) /g, '\n  $1 ')
    .replace(/,\s*/g, ', ')
    .replace(/\(\s+/g, '(').replace(/\s+\)/g, ')')
    .replace(/\s*;\s*/g, ';\n')
    .trim()
  return s.replace(/\u0000(\d+)\u0000/g, (_, idx: string) => kept[Number(idx)]!)
}

export const convertTools: ItTool[] = [
  {
    slug: 'case-converter', name: 'Chuyển đổi kiểu chữ', category: TEXT,
    desc: 'Đổi văn bản sang chữ thường, chữ hoa, Title Case, camelCase, snake_case, kebab-case…',
    keywords: 'case converter chu hoa chu thuong camelcase snake_case kebab pascal title',
    fields: [ta('Văn bản', 'Ví dụ: xin chào thế giới')],
    compute: (v) => {
      const s = need(v, 'văn bản')
      const words = s.replace(/([a-zà-ỹ0-9])([A-ZÀ-Ỹ])/g, '$1 $2')
        .split(/[^\p{L}\p{N}]+/u).filter(Boolean)
      const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
      const lowerWords = words.map(w => w.toLowerCase())
      const lines: [string, string][] = [
        ['chữ thường', s.toLowerCase()],
        ['CHỮ HOA', s.toUpperCase()],
        ['Title Case', s.toLowerCase().replace(/(^|[\s(\["'])(\p{L})/gu, (_, p: string, c: string) => p + c.toUpperCase())],
        ['Sentence case', s.toLowerCase().replace(/(^\s*\p{L}|[.!?]\s+\p{L})/gu, c => c.toUpperCase())],
        ['camelCase', lowerWords.map((w, idx) => idx === 0 ? w : cap(w)).join('')],
        ['PascalCase', words.map(cap).join('')],
        ['snake_case', lowerWords.join('_')],
        ['kebab-case', lowerWords.join('-')],
        ['CONSTANT_CASE', lowerWords.join('_').toUpperCase()],
        ['aLtErNaTiNg', [...s].map((c, idx) => idx % 2 ? c.toUpperCase() : c.toLowerCase()).join('')],
      ]
      return { output: lines.map(([k, val]) => `${k.padEnd(15)} ${val}`).join('\n') }
    },
  },
  {
    slug: 'color-converter', name: 'Chuyển đổi màu sắc', category: DATA,
    desc: 'Đổi màu giữa HEX, RGB, HSL, HSV và CMYK.',
    keywords: 'color converter mau hex rgb hsl hsv cmyk',
    fields: [
      { key: 'picker', label: 'Chọn màu', type: 'color', default: '#3b82f6' },
      { key: 'input', label: 'Hoặc nhập mã màu (ưu tiên nếu có)', type: 'text', placeholder: '#3b82f6 · rgb(59,130,246) · hsl(217,91%,60%)' },
    ],
    compute: (v) => {
      const color = parseColor((v.input ?? '').trim() || v.picker || '#000000')
      const hex = `#${[color.r, color.g, color.b].map(x => x.toString(16).padStart(2, '0')).join('')}`
      return {
        output: describeColor(color),
        html: `<div style="height:64px;border-radius:8px;border:1px solid #8884;background:${hex}"></div>`,
      }
    },
  },
  {
    slug: 'date-time-converter', name: 'Chuyển đổi ngày giờ & timestamp', category: DATA,
    desc: 'Đổi qua lại giữa Unix timestamp, ISO 8601 và giờ theo múi giờ chọn.',
    keywords: 'date time converter timestamp unix epoch iso mui gio timezone',
    fields: [
      { key: 'input', label: 'Timestamp (giây/mili-giây) hoặc ngày giờ ISO', type: 'text', placeholder: '1735689600 hoặc 2026-01-01T00:00:00Z — để trống = bây giờ' },
      sel('tz', 'Múi giờ hiển thị', [
        ['Asia/Ho_Chi_Minh', 'Việt Nam (Asia/Ho_Chi_Minh)'], ['UTC', 'UTC'],
        ['Asia/Tokyo', 'Tokyo'], ['Asia/Singapore', 'Singapore'], ['Europe/London', 'London'],
        ['Europe/Paris', 'Paris'], ['America/New_York', 'New York'], ['America/Los_Angeles', 'Los Angeles'],
        ['Australia/Sydney', 'Sydney'],
      ]),
    ],
    compute: (v) => {
      const raw = (v.input ?? '').trim()
      let date: Date
      if (!raw) date = new Date()
      else if (/^-?\d+(\.\d+)?$/.test(raw)) {
        const num = Number(raw)
        date = new Date(Math.abs(num) >= 1e12 ? num : num * 1000)
      } else date = new Date(raw)
      if (Number.isNaN(date.getTime())) throw new Error('Không đọc được ngày giờ. Hãy nhập timestamp hoặc chuỗi ISO như 2026-01-01T08:00:00+07:00.')
      const tz = v.tz || 'Asia/Ho_Chi_Minh'
      const fmt = new Intl.DateTimeFormat('vi-VN', {
        timeZone: tz, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
      })
      const diffSec = Math.round((Date.now() - date.getTime()) / 1000)
      const rel = Math.abs(diffSec) < 60 ? 'vừa xong'
        : `${Math.abs(diffSec) < 3600 ? `${Math.round(Math.abs(diffSec) / 60)} phút`
          : Math.abs(diffSec) < 86400 ? `${Math.round(Math.abs(diffSec) / 3600)} giờ`
            : `${Math.round(Math.abs(diffSec) / 86400)} ngày`} ${diffSec > 0 ? 'trước' : 'nữa'}`
      return {
        output: [
          `Giờ ${tz}: ${fmt.format(date)}`,
          `ISO 8601 (UTC): ${date.toISOString()}`,
          `RFC 2822: ${date.toUTCString()}`,
          `Unix timestamp (giây): ${Math.floor(date.getTime() / 1000)}`,
          `Unix timestamp (mili-giây): ${date.getTime()}`,
          `Tương đối: ${rel}`,
        ].join('\n'),
      }
    },
  },
  {
    slug: 'html-entities', name: 'Mã hoá / giải mã HTML entities', category: TEXT,
    desc: 'Chuyển ký tự đặc biệt thành &amp; &lt; &#…; và ngược lại.',
    keywords: 'html entities encode decode escape amp lt gt',
    fields: [
      ta('Nội dung'),
      sel('mode', 'Chiều chuyển đổi', [['encode', 'Mã hoá (ký tự → entity)'], ['decode', 'Giải mã (entity → ký tự)']]),
      chk('nonAscii', 'Mã hoá cả ký tự ngoài ASCII (tiếng Việt…)'),
    ],
    compute: (v) => {
      const s = need(v)
      if (v.mode === 'decode') {
        const named: Record<string, string> = {
          amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: '\u00a0', copy: '©', reg: '®',
          trade: '™', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»', deg: '°',
          plusmn: '±', times: '×', divide: '÷', frac12: '½', euro: '€', pound: '£', yen: '¥', cent: '¢',
        }
        return {
          output: s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g, (m, body: string) => {
            if (body.startsWith('#x')) return String.fromCodePoint(parseInt(body.slice(2), 16))
            if (body.startsWith('#')) return String.fromCodePoint(parseInt(body.slice(1), 10))
            return named[body] ?? m
          }),
        }
      }
      const basic: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }
      return {
        output: [...s].map((c) => {
          if (basic[c]) return basic[c]
          if (on(v, 'nonAscii') && c.codePointAt(0)! > 127) return `&#${c.codePointAt(0)};`
          return c
        }).join(''),
      }
    },
  },
  {
    slug: 'integer-base-converter', name: 'Chuyển đổi cơ số nguyên', category: DATA,
    desc: 'Đổi số nguyên giữa hệ nhị phân, bát phân, thập phân, thập lục phân (số lớn tuỳ ý).',
    keywords: 'integer base converter co so nhi phan thap luc phan binary hex octal',
    fields: [
      { key: 'input', label: 'Số nguyên', type: 'text', placeholder: 'Ví dụ: 255 hoặc ff' },
      sel('from', 'Cơ số nguồn', [['10', 'Thập phân (10)'], ['2', 'Nhị phân (2)'], ['8', 'Bát phân (8)'], ['16', 'Thập lục phân (16)'], ['36', 'Cơ số 36']]),
    ],
    compute: (v) => {
      const raw = need(v, 'số nguyên').trim().replace(/[\s_]/g, '')
      const base = Number(v.from || 10)
      const neg = raw.startsWith('-')
      const digits = (neg || raw.startsWith('+') ? raw.slice(1) : raw).replace(/^0[xXbBoO]/, '')
      if (!digits) throw new Error('Hãy nhập một số nguyên hợp lệ.')
      let value = 0n
      for (const c of digits.toLowerCase()) {
        const d = '0123456789abcdefghijklmnopqrstuvwxyz'.indexOf(c)
        if (d < 0 || d >= base) throw new Error(`Ký tự "${c}" không hợp lệ trong cơ số ${base}.`)
        value = value * BigInt(base) + BigInt(d)
      }
      if (neg) value = -value
      const bin = value.toString(2)
      const grouped = (neg ? '-' : '') + bin.replace('-', '').padStart(Math.ceil(bin.replace('-', '').length / 4) * 4, '0').replace(/(.{4})/g, '$1 ').trim()
      return {
        output: [
          `Nhị phân (2):       ${bin}   (${grouped})`,
          `Bát phân (8):       ${value.toString(8)}`,
          `Thập phân (10):     ${value.toString(10)}`,
          `Thập lục phân (16): ${value.toString(16).toUpperCase()}`,
          `Cơ số 36:           ${value.toString(36).toUpperCase()}`,
        ].join('\n'),
      }
    },
  },
  {
    slug: 'json-minify', name: 'Nén / định dạng JSON', category: DATA,
    desc: 'Nén JSON thành một dòng hoặc định dạng lại có thụt lề, kèm thống kê dung lượng.',
    keywords: 'json minify compress format prettify nen dinh dang',
    fields: [
      ta('JSON', '{"ten": "DiffViet", "phien_ban": 1}'),
      sel('mode', 'Kiểu xuất', [['minify', 'Nén một dòng'], ['2', 'Định dạng thụt 2 khoảng trắng'], ['4', 'Định dạng thụt 4 khoảng trắng'], ['tab', 'Định dạng thụt tab']]),
    ],
    compute: (v) => {
      const source = need(v, 'JSON')
      const value = parseJson(source)
      const output = v.mode === 'minify' || !v.mode ? JSON.stringify(value)
        : JSON.stringify(value, null, v.mode === 'tab' ? '\t' : Number(v.mode))
      const before = enc.encode(source).length, after = enc.encode(output).length
      return { output: `${output}\n\n— Dung lượng: ${before} → ${after} byte (${before ? Math.round((1 - after / before) * 100) : 0}% nhỏ hơn).` }
    },
  },
  {
    slug: 'json-to-csv', name: 'JSON sang CSV', category: DATA,
    desc: 'Chuyển mảng object JSON thành bảng CSV (hỗ trợ lồng nhau, chọn dấu phân cách).',
    keywords: 'json to csv bang spreadsheet excel',
    fields: [
      ta('JSON (mảng các object)', '[{"ten":"An","tuoi":20},{"ten":"Bình","tuoi":21}]'),
      sel('sep', 'Dấu phân cách', [[',', 'Phẩy (,)'], [';', 'Chấm phẩy (;)'], ['\t', 'Tab']]),
      chk('flatten', 'Làm phẳng object lồng nhau (a.b.c)', true),
    ],
    compute: (v) => {
      const value = parseJson(need(v, 'JSON'))
      const rows = Array.isArray(value) ? value : [value]
      if (!rows.length || !rows.every(isObj)) throw new Error('Cần một mảng các object, ví dụ [{"ten":"An"}].')
      const flat = (obj: Record<string, unknown>, prefix = ''): Record<string, unknown> => {
        const out: Record<string, unknown> = {}
        for (const [k, val] of Object.entries(obj)) {
          const key = prefix ? `${prefix}.${k}` : k
          if (on(v, 'flatten') && isObj(val)) Object.assign(out, flat(val, key))
          else out[key] = val
        }
        return out
      }
      const flatRows = rows.map(r => flat(r as Record<string, unknown>))
      const headers = [...new Set(flatRows.flatMap(r => Object.keys(r)))]
      const sep = v.sep || ','
      const cell = (x: unknown) => {
        const s = x === null || x === undefined ? '' : isObj(x) || Array.isArray(x) ? JSON.stringify(x) : String(x)
        return /["\n\r]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s
      }
      return { output: [headers.map(cell).join(sep), ...flatRows.map(r => headers.map(h => cell(r[h])).join(sep))].join('\n') }
    },
  },
  {
    slug: 'json-to-toml', name: 'JSON sang TOML', category: DATA,
    desc: 'Chuyển object JSON thành TOML (bảng lồng nhau, mảng bảng).',
    keywords: 'json to toml chuyen doi',
    fields: [ta('JSON', '{"server":{"host":"localhost","port":8080}}')],
    compute: v => ({ output: toToml(parseJson(need(v, 'JSON'))) }),
  },
  {
    slug: 'json-to-xml', name: 'JSON sang XML', category: DATA,
    desc: 'Chuyển JSON thành XML; khoá "@tên" thành thuộc tính, "#text" thành nội dung chữ.',
    keywords: 'json to xml chuyen doi',
    fields: [
      ta('JSON', '{"nguoi":{"@id":"1","ten":"An"}}'),
      { key: 'root', label: 'Tên thẻ gốc (khi JSON không có một khoá gốc duy nhất)', type: 'text', default: 'root' },
      chk('decl', 'Thêm khai báo <?xml …?>', true),
    ],
    compute: (v) => {
      const value = parseJson(need(v, 'JSON'))
      const body = isObj(value) && Object.keys(value).length === 1
        ? valueToXml(Object.keys(value)[0]!, Object.values(value)[0], '  ', 0)
        : valueToXml(v.root || 'root', value, '  ', 0)
      return { output: (on(v, 'decl') ? '<?xml version="1.0" encoding="UTF-8"?>\n' : '') + body }
    },
  },
  {
    slug: 'json-to-yaml-converter', name: 'JSON sang YAML', category: DATA,
    desc: 'Chuyển JSON thành YAML dễ đọc.',
    keywords: 'json to yaml converter chuyen doi',
    fields: [ta('JSON', '{"ten":"DiffViet","tinh_nang":["diff","chuyển đổi"]} ')],
    compute: v => ({ output: toYaml(parseJson(need(v, 'JSON'))) + '\n' }),
  },
  {
    slug: 'json-viewer', name: 'Xem cấu trúc JSON', category: DATA,
    desc: 'Định dạng JSON và xem cây cấu trúc thu gọn/mở rộng kèm thống kê.',
    keywords: 'json viewer xem cau truc tree format',
    fields: [ta('JSON')],
    compute: (v) => {
      const value = parseJson(need(v, 'JSON'))
      return {
        output: `${JSON.stringify(value, null, 2)}\n\n— ${statsOf(value)}`,
        html: treeHtml(value, 'gốc'),
      }
    },
  },
  {
    slug: 'list-converter', name: 'Chuyển đổi danh sách', category: TEXT,
    desc: 'Đổi danh sách giữa các dòng, dấu phẩy, mảng JSON, SQL IN…; sắp xếp và khử trùng.',
    keywords: 'list converter danh sach join split sql in json array',
    fields: [
      ta('Danh sách (mỗi dòng một mục, hoặc cách nhau bằng dấu phẩy)'),
      sel('from', 'Định dạng vào', [['lines', 'Mỗi dòng một mục'], ['comma', 'Cách nhau bằng dấu phẩy'], ['semicolon', 'Cách nhau bằng chấm phẩy']]),
      sel('to', 'Định dạng ra', [
        ['comma', 'Cách nhau bằng dấu phẩy'], ['lines', 'Mỗi dòng một mục'],
        ['json', 'Mảng JSON'], ['sql', "SQL IN ('a', 'b')"], ['quoted', "Trích dẫn đơn 'a', 'b'"],
        ['bullets', 'Gạch đầu dòng (- mục)'], ['numbered', 'Đánh số (1. mục)'],
      ]),
      chk('trim', 'Cắt khoảng trắng thừa', true),
      chk('dedupe', 'Khử mục trùng'),
      chk('sort', 'Sắp xếp A–Z'),
      chk('dropEmpty', 'Bỏ mục rỗng', true),
    ],
    compute: (v) => {
      let items = need(v, 'danh sách').split(v.from === 'comma' ? ',' : v.from === 'semicolon' ? ';' : /\r?\n/)
      if (on(v, 'trim')) items = items.map(s => s.trim())
      if (on(v, 'dropEmpty')) items = items.filter(Boolean)
      if (on(v, 'dedupe')) items = [...new Set(items)]
      if (on(v, 'sort')) items = [...items].sort((a, b) => a.localeCompare(b, 'vi'))
      const q = (s: string) => `'${s.replace(/'/g, '\'\'')}'`
      const output = v.to === 'lines' ? items.join('\n')
        : v.to === 'json' ? JSON.stringify(items, null, 2)
          : v.to === 'sql' ? `IN (${items.map(q).join(', ')})`
            : v.to === 'quoted' ? items.map(q).join(', ')
              : v.to === 'bullets' ? items.map(s => `- ${s}`).join('\n')
                : v.to === 'numbered' ? items.map((s, idx) => `${idx + 1}. ${s}`).join('\n')
                  : items.join(', ')
      return { output: `${output}\n\n— ${items.length} mục.` }
    },
  },
  {
    slug: 'markdown-to-html', name: 'Markdown sang HTML', category: TEXT,
    desc: 'Chuyển Markdown (tiêu đề, danh sách, bảng, mã…) thành HTML an toàn, kèm xem trước.',
    keywords: 'markdown to html md chuyen doi',
    fields: [ta('Markdown', '# Tiêu đề\n\nĐoạn **đậm** và *nghiêng*.')],
    compute: (v) => {
      const html = markdownToHtml(need(v, 'Markdown'))
      return { output: html, html }
    },
  },
  {
    slug: 'roman-numeral-converter', name: 'Chuyển đổi số La Mã', category: DATA,
    desc: 'Đổi số nguyên 1–3999 sang số La Mã và ngược lại (tự nhận diện chiều).',
    keywords: 'roman numeral so la ma converter',
    fields: [{ key: 'input', label: 'Số nguyên hoặc số La Mã', type: 'text', placeholder: '2026 hoặc MMXXVI' }],
    compute: (v) => {
      const raw = need(v, 'số').trim().toUpperCase()
      const table: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'],
        [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
      if (/^\d+$/.test(raw)) {
        let num = Number(raw)
        if (num < 1 || num > 3999) throw new Error('Số La Mã chuẩn chỉ biểu diễn được 1–3999.')
        let roman = ''
        for (const [val, sym] of table) while (num >= val) { roman += sym; num -= val }
        return { output: `${raw} = ${roman}` }
      }
      if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(raw) || !raw) {
        throw new Error('Không phải số La Mã hợp lệ (ví dụ: MMXXVI, XLIX).')
      }
      const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }
      let total = 0
      for (let idx = 0; idx < raw.length; idx++) {
        const cur = values[raw[idx]!]!, next = values[raw[idx + 1] ?? ''] ?? 0
        total += cur < next ? -cur : cur
      }
      return { output: `${raw} = ${total}` }
    },
  },
  {
    slug: 'slugify-string', name: 'Tạo slug từ chuỗi', category: TEXT,
    desc: 'Biến tiêu đề tiếng Việt thành slug URL không dấu, ví dụ "Xin chào" → "xin-chao".',
    keywords: 'slugify slug url khong dau tieu de',
    fields: [
      ta('Văn bản / tiêu đề', 'Hướng dẫn sử dụng DiffViet'),
      sel('sep', 'Dấu phân cách', [['-', 'Gạch ngang (-)'], ['_', 'Gạch dưới (_)']]),
      chk('keepCase', 'Giữ nguyên hoa/thường'),
    ],
    compute: (v) => {
      const sep = v.sep || '-'
      const slug = need(v, 'văn bản').split(/\r?\n/).map(line =>
        stripAccents(line).replace(/[^A-Za-z0-9]+/g, sep).replace(new RegExp(`^\\${sep}+|\\${sep}+$`, 'g'), ''))
        .map(s => on(v, 'keepCase') ? s : s.toLowerCase()).join('\n')
      return { output: slug }
    },
  },
  {
    slug: 'sql-prettify', name: 'Định dạng SQL', category: DATA,
    desc: 'Làm đẹp câu lệnh SQL: viết hoa từ khoá, xuống dòng theo mệnh đề.',
    keywords: 'sql prettify format dinh dang lam dep truy van',
    fields: [ta('Câu lệnh SQL', "select id, ten from nguoi_dung where tuoi > 18 and thanh_pho = 'Hà Nội' order by ten")],
    compute: v => ({ output: prettifySql(need(v, 'SQL')) }),
  },
  {
    slug: 'temperature-converter', name: 'Chuyển đổi nhiệt độ', category: DATA,
    desc: 'Đổi nhiệt độ giữa Celsius, Fahrenheit, Kelvin và Rankine.',
    keywords: 'temperature converter nhiet do celsius fahrenheit kelvin',
    fields: [
      { key: 'input', label: 'Giá trị nhiệt độ', type: 'number', default: '37' },
      sel('from', 'Đơn vị nguồn', [['c', 'Celsius (°C)'], ['f', 'Fahrenheit (°F)'], ['k', 'Kelvin (K)'], ['r', 'Rankine (°R)']]),
    ],
    compute: (v) => {
      const num = Number(v.input)
      if (!Number.isFinite(num)) throw new Error('Hãy nhập một con số nhiệt độ.')
      const celsius = v.from === 'f' ? (num - 32) * 5 / 9
        : v.from === 'k' ? num - 273.15
          : v.from === 'r' ? (num - 491.67) * 5 / 9 : num
      if (celsius < -273.15) throw new Error('Nhiệt độ thấp hơn độ không tuyệt đối (-273,15 °C).')
      const fmt = (x: number) => Number(x.toFixed(2)).toLocaleString('vi-VN')
      return {
        output: [
          `Celsius:    ${fmt(celsius)} °C`,
          `Fahrenheit: ${fmt(celsius * 9 / 5 + 32)} °F`,
          `Kelvin:     ${fmt(celsius + 273.15)} K`,
          `Rankine:    ${fmt((celsius + 273.15) * 9 / 5)} °R`,
        ].join('\n'),
      }
    },
  },
  {
    slug: 'text-to-binary', name: 'Văn bản sang nhị phân', category: TEXT,
    desc: 'Mã hoá văn bản (UTF-8) thành dãy bit 8 ký tự và giải mã ngược lại.',
    keywords: 'text to binary nhi phan ma hoa giai ma utf-8',
    fields: [
      ta('Nội dung'),
      sel('mode', 'Chiều chuyển đổi', [['encode', 'Văn bản → nhị phân'], ['decode', 'Nhị phân → văn bản']]),
    ],
    compute: (v) => {
      const s = need(v)
      if (v.mode === 'decode') {
        const bits = s.replace(/[^01]/g, '')
        if (!bits || bits.length % 8) throw new Error('Dãy nhị phân phải gồm các nhóm 8 bit (ví dụ: 01000001 01100010).')
        const bytes = new Uint8Array(bits.length / 8)
        for (let idx = 0; idx < bytes.length; idx++) bytes[idx] = parseInt(bits.slice(idx * 8, idx * 8 + 8), 2)
        return { output: new TextDecoder().decode(bytes) }
      }
      return { output: [...enc.encode(s)].map(b => b.toString(2).padStart(8, '0')).join(' ') }
    },
  },
  {
    slug: 'text-to-nato-alphabet', name: 'Bảng chữ cái NATO', category: TEXT,
    desc: 'Đọc đánh vần văn bản theo bảng chữ cái ngữ âm NATO (Alfa, Bravo, Charlie…).',
    keywords: 'nato alphabet ngu am danh van alfa bravo',
    fields: [{ key: 'input', label: 'Văn bản', type: 'text', placeholder: 'Ví dụ: DiffViet 2026' }],
    compute: (v) => {
      const nato: Record<string, string> = {
        a: 'Alfa', b: 'Bravo', c: 'Charlie', d: 'Delta', e: 'Echo', f: 'Foxtrot', g: 'Golf',
        h: 'Hotel', i: 'India', j: 'Juliett', k: 'Kilo', l: 'Lima', m: 'Mike', n: 'November',
        o: 'Oscar', p: 'Papa', q: 'Quebec', r: 'Romeo', s: 'Sierra', t: 'Tango', u: 'Uniform',
        v: 'Victor', w: 'Whiskey', x: 'X-ray', y: 'Yankee', z: 'Zulu',
        0: 'Zero', 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine',
      }
      const words = stripAccents(need(v, 'văn bản')).split(/\s+/).filter(Boolean)
        .map(word => [...word].map(c => nato[c.toLowerCase()] ?? `(${c})`).join(' '))
      return { output: words.join('\n') }
    },
  },
  {
    slug: 'text-to-unicode', name: 'Văn bản sang Unicode', category: TEXT,
    desc: 'Chuyển văn bản thành mã \\uXXXX / U+XXXX và giải mã ngược lại.',
    keywords: 'text to unicode ma hoa giai ma codepoint',
    fields: [
      ta('Nội dung'),
      sel('mode', 'Chiều chuyển đổi', [['encode', 'Văn bản → mã Unicode'], ['decode', 'Mã Unicode → văn bản']]),
      sel('format', 'Định dạng mã', [['escape', '\\uXXXX (kiểu JavaScript/JSON)'], ['codepoint', 'U+XXXX'], ['entity', '&#xXXXX; (HTML)']]),
    ],
    compute: (v) => {
      const s = need(v)
      if (v.mode === 'decode') {
        return {
          output: s
            .replace(/\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})/g, (_, a: string, b: string) =>
              String.fromCodePoint(parseInt(a ?? b, 16)))
            .replace(/U\+([0-9a-fA-F]{4,6})/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
            .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16))),
        }
      }
      return {
        output: [...s].map((c) => {
          const code = c.codePointAt(0)!
          if (v.format === 'codepoint') return `U+${code.toString(16).toUpperCase().padStart(4, '0')}`
          if (v.format === 'entity') return `&#x${code.toString(16).toUpperCase()};`
          return code > 0xFFFF ? `\\u{${code.toString(16)}}` : `\\u${code.toString(16).padStart(4, '0')}`
        }).join(v.format === 'escape' ? '' : ' '),
      }
    },
  },
  {
    slug: 'toml-to-json', name: 'TOML sang JSON', category: DATA,
    desc: 'Chuyển TOML thành JSON (bảng, mảng bảng, khoá chấm…).',
    keywords: 'toml to json chuyen doi',
    fields: [ta('TOML', '[server]\nhost = "localhost"\nport = 8080')],
    compute: v => ({ output: JSON.stringify(parseToml(need(v, 'TOML')), null, 2) }),
  },
  {
    slug: 'toml-to-yaml', name: 'TOML sang YAML', category: DATA,
    desc: 'Chuyển TOML thành YAML.',
    keywords: 'toml to yaml chuyen doi',
    fields: [ta('TOML')],
    compute: v => ({ output: toYaml(parseToml(need(v, 'TOML'))) + '\n' }),
  },
  {
    slug: 'xml-formatter', name: 'Định dạng XML', category: DATA,
    desc: 'Làm đẹp XML có thụt lề hoặc nén thành một dòng.',
    keywords: 'xml formatter format prettify minify dinh dang',
    fields: [
      ta('XML', '<goc><muc id="1">Nội dung</muc></goc>'),
      sel('mode', 'Kiểu xuất', [['2', 'Thụt 2 khoảng trắng'], ['4', 'Thụt 4 khoảng trắng'], ['tab', 'Thụt tab'], ['minify', 'Nén một dòng']]),
    ],
    compute: (v) => {
      const indent = v.mode === 'tab' ? '\t' : ' '.repeat(Number(v.mode) || 2)
      return { output: formatXml(need(v, 'XML'), indent, v.mode === 'minify') }
    },
  },
  {
    slug: 'xml-to-json', name: 'XML sang JSON', category: DATA,
    desc: 'Chuyển XML thành JSON; thuộc tính thành khoá "@tên", nội dung chữ thành "#text".',
    keywords: 'xml to json chuyen doi',
    fields: [ta('XML')],
    compute: v => ({ output: JSON.stringify(parseXmlValue(need(v, 'XML')), null, 2) }),
  },
  {
    slug: 'yaml-to-json-converter', name: 'YAML sang JSON', category: DATA,
    desc: 'Chuyển YAML thành JSON.',
    keywords: 'yaml to json converter chuyen doi',
    fields: [ta('YAML', 'ten: DiffViet\nphien_ban: 1')],
    compute: v => ({ output: JSON.stringify(parseYaml(need(v, 'YAML')), null, 2) }),
  },
  {
    slug: 'yaml-to-toml', name: 'YAML sang TOML', category: DATA,
    desc: 'Chuyển YAML (object ở gốc) thành TOML.',
    keywords: 'yaml to toml chuyen doi',
    fields: [ta('YAML')],
    compute: v => ({ output: toToml(parseYaml(need(v, 'YAML'))) }),
  },
  {
    slug: 'yaml-viewer', name: 'Xem cấu trúc YAML', category: DATA,
    desc: 'Chuẩn hoá YAML, xem cây cấu trúc và thống kê.',
    keywords: 'yaml viewer xem cau truc tree format',
    fields: [ta('YAML')],
    compute: (v) => {
      const value = parseYaml(need(v, 'YAML'))
      return {
        output: `${toYaml(value)}\n\n— ${statsOf(value)}`,
        html: treeHtml(value, 'gốc'),
      }
    },
  },
  {
    slug: 'numeronym-generator', name: 'Tạo numeronym', category: TEXT,
    desc: 'Rút gọn từ thành dạng chữ đầu + số chữ giữa + chữ cuối, ví dụ internationalization → i18n.',
    keywords: 'numeronym rut gon i18n k8s a11y',
    fields: [ta('Văn bản', 'internationalization accessibility kubernetes')],
    compute: (v) => ({
      output: need(v, 'văn bản').replace(/[\p{L}]+/gu, (word) => {
        const chars = [...word]
        return chars.length > 2 ? `${chars[0]}${chars.length - 2}${chars[chars.length - 1]}` : word
      }),
    }),
  },
  {
    slug: 'email-normalizer', name: 'Chuẩn hoá email', category: TEXT,
    desc: 'Chuẩn hoá địa chỉ email: chữ thường, bỏ dấu chấm/phần +tag ở Gmail, đổi tên miền quốc tế sang punycode.',
    keywords: 'email normalizer chuan hoa gmail punycode',
    fields: [
      ta('Email (mỗi dòng một địa chỉ)', 'Nguyen.Van.A+hop@gmail.com'),
      chk('gmail', 'Áp dụng quy tắc Gmail (bỏ dấu chấm và +tag)', true),
    ],
    compute: (v) => {
      const lines = need(v, 'email').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
      const out = lines.map((raw) => {
        const m = /^([^@\s]+)@([^@\s]+\.[^@\s]+)$/.exec(raw)
        if (!m) return `${raw}  ← không phải email hợp lệ`
        let local = m[1]!.toLowerCase()
        let domain = m[2]!.toLowerCase()
        try { domain = new URL(`http://${domain}`).hostname } catch { /* giữ nguyên */ }
        if (domain === 'googlemail.com') domain = 'gmail.com'
        if (on(v, 'gmail') && domain === 'gmail.com') local = local.split('+')[0]!.replace(/\./g, '')
        return `${local}@${domain}`
      })
      return { output: out.join('\n') }
    },
  },
]
