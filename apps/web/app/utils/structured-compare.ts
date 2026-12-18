// Structural compare detection for DiffTool (Walter 18/12): JSON/YAML/XML
// live in the text/code frame; when the content is one of those kinds the
// options modal offers "So sánh theo cấu trúc" (canonicalize before diff
// so key order / formatting never counts as a change).

export type StructuredKind = 'json' | 'yaml' | 'xml'

const EXT_KIND: Record<string, StructuredKind> = {
  json: 'json', yaml: 'yaml', yml: 'yaml', xml: 'xml',
}

function kindFromName(name: string): StructuredKind | null {
  const ext = name.split(/[?#]/)[0]?.split('.').pop()?.toLowerCase() ?? ''
  return EXT_KIND[ext] ?? null
}

function kindFromContent(text: string): StructuredKind | null {
  const head = text.slice(0, 400).trimStart()
  if (head.startsWith('{') || head.startsWith('[')) return 'json'
  if (head.startsWith('<')) return 'xml'
  return null
}

/**
 * Which structured kind (if any) the panes hold: explicit highlight
 * language first, then file-name extensions, then content sniffing.
 */
export function detectStructuredKind(input: {
  language: string
  leftName: string
  rightName: string
  left: string
  right: string
}): StructuredKind | null {
  if (input.language === 'json' || input.language === 'yaml' || input.language === 'xml') {
    return input.language
  }
  return kindFromName(input.leftName)
    ?? kindFromName(input.rightName)
    ?? kindFromContent(input.left)
    ?? kindFromContent(input.right)
}
