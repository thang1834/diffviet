// Tiny XML parser for Office/ODS parts and XML semantic diff.
// No external entities are ever resolved (XXE-safe by construction);
// DTDs are skipped, depth and node count are capped.
export interface XmlNode {
  tag: string
  local: string
  attrs: Record<string, string>
  children: XmlNode[]
  text: string
}

const MAX_DEPTH = 200
const MAX_NODES = 2_000_000

export function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (match, body: string) => {
    if (body === 'amp') return '&'
    if (body === 'lt') return '<'
    if (body === 'gt') return '>'
    if (body === 'quot') return '"'
    if (body === 'apos') return "'"
    const code = body.startsWith('#x') ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
    return Number.isFinite(code) ? String.fromCodePoint(code) : match
  })
}

export function parseXml(source: string): XmlNode {
  const root: XmlNode = { tag: '#root', local: '#root', attrs: {}, children: [], text: '' }
  const stack: XmlNode[] = [root]
  let nodes = 0
  let i = 0
  const pushText = (raw: string) => {
    if (raw) stack[stack.length - 1]!.text += decodeXmlEntities(raw)
  }
  while (i < source.length) {
    const lt = source.indexOf('<', i)
    if (lt < 0) { pushText(source.slice(i)); break }
    pushText(source.slice(i, lt))
    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt)
      i = end < 0 ? source.length : end + 3
      continue
    }
    if (source.startsWith('<![CDATA[', lt)) {
      const end = source.indexOf(']]>', lt)
      const inner = end < 0 ? source.slice(lt + 9) : source.slice(lt + 9, end)
      stack[stack.length - 1]!.text += inner
      i = end < 0 ? source.length : end + 3
      continue
    }
    if (source.startsWith('<?', lt) || source.startsWith('<!', lt)) {
      // Processing instruction or DOCTYPE: skip, never resolve entities.
      let depth = 0
      let j = lt
      while (j < source.length) {
        if (source[j] === '[') depth++
        else if (source[j] === ']') depth--
        else if (source[j] === '>' && depth <= 0) break
        j++
      }
      i = j + 1
      continue
    }
    const gt = source.indexOf('>', lt)
    if (gt < 0) throw new Error('XML hỏng: thiếu dấu > đóng thẻ.')
    const inside = source.slice(lt + 1, gt)
    i = gt + 1
    if (inside.startsWith('/')) {
      const closing = inside.slice(1).trim()
      // Pop until the matching tag; tolerate minor mismatches.
      for (let s = stack.length - 1; s > 0; s--) {
        if (stack[s]!.tag === closing) { stack.length = s; break }
      }
      continue
    }
    const selfClosing = inside.endsWith('/')
    const body = selfClosing ? inside.slice(0, -1) : inside
    const spaceAt = body.search(/\s/)
    const tag = (spaceAt < 0 ? body : body.slice(0, spaceAt)).trim()
    if (!tag) continue
    const attrs: Record<string, string> = {}
    if (spaceAt >= 0) {
      const attrSource = body.slice(spaceAt)
      const attrPattern = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
      let match: RegExpExecArray | null
      while ((match = attrPattern.exec(attrSource)) !== null) {
        attrs[match[1]!] = decodeXmlEntities(match[2] ?? match[3] ?? '')
      }
    }
    if (++nodes > MAX_NODES) throw new Error('XML có quá nhiều nút.')
    if (stack.length > MAX_DEPTH) throw new Error('XML lồng nhau quá sâu.')
    const node: XmlNode = {
      tag,
      local: tag.includes(':') ? tag.slice(tag.indexOf(':') + 1) : tag,
      attrs,
      children: [],
      text: '',
    }
    stack[stack.length - 1]!.children.push(node)
    if (!selfClosing) stack.push(node)
  }
  const first = root.children[0]
  if (!first) throw new Error('XML không có phần tử gốc.')
  return first
}

export function findAll(node: XmlNode, local: string, out: XmlNode[] = []): XmlNode[] {
  if (node.local === local) out.push(node)
  for (const child of node.children) findAll(child, local, out)
  return out
}

export function findFirst(node: XmlNode, local: string): XmlNode | undefined {
  if (node.local === local) return node
  for (const child of node.children) {
    const hit = findFirst(child, local)
    if (hit) return hit
  }
  return undefined
}

export function childByLocal(node: XmlNode, local: string): XmlNode | undefined {
  return node.children.find(child => child.local === local)
}

export function textOf(node: XmlNode): string {
  let out = node.text
  for (const child of node.children) out += textOf(child)
  return out
}

export function attrByLocal(node: XmlNode, local: string): string | undefined {
  for (const [key, value] of Object.entries(node.attrs)) {
    if (key === local || key.endsWith(`:${local}`)) return value
  }
  return undefined
}
