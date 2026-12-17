// Lightweight regex syntax highlighting. Deliberately tiny: no Monaco and
// no grammar bundles in the first load (bundle budget, feature #10/#18).
export interface HighlightToken { text: string; kind: 'keyword' | 'string' | 'number' | 'comment' | 'plain' }

const KEYWORDS: Record<string, string[]> = {
  javascript: 'const let var function return if else for while class import from export new await async try catch throw switch case break continue typeof null undefined true false this'.split(' '),
  typescript: 'const let var function return if else for while class import from export new await async interface type enum implements extends public private readonly null undefined true false this'.split(' '),
  python: 'def return if elif else for while class import from as with try except finally raise lambda None True False pass yield async await'.split(' '),
  java: 'public private protected class interface extends implements static final void int long double boolean if else for while return new try catch throw package import null true false this'.split(' '),
  rust: 'fn let mut struct enum impl trait pub use mod match if else for while loop return const static ref move async await true false self Self'.split(' '),
  go: 'func var const type struct interface map chan go defer return if else for range switch case break continue package import nil true false'.split(' '),
  sql: 'SELECT FROM WHERE INSERT INTO UPDATE DELETE JOIN LEFT RIGHT INNER OUTER ON GROUP BY ORDER LIMIT OFFSET CREATE TABLE PRIMARY KEY NOT NULL AND OR AS DISTINCT'.split(' '),
  json: ['true', 'false', 'null'],
  yaml: ['true', 'false', 'null'],
  bash: 'if then else elif fi for while do done case esac function return echo export local set'.split(' '),
}

export const LANGUAGES = ['auto', 'plain', 'javascript', 'typescript', 'python', 'java', 'rust', 'go', 'sql', 'json', 'yaml', 'xml', 'bash', 'markdown', 'log'] as const
export type Language = typeof LANGUAGES[number]

export function detectLanguage(fileName: string, text: string): Language {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  const byExt: Record<string, Language> = {
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
    ts: 'typescript', tsx: 'typescript', py: 'python', java: 'java', rs: 'rust',
    go: 'go', sql: 'sql', json: 'json', yaml: 'yaml', yml: 'yaml', xml: 'xml',
    sh: 'bash', bash: 'bash', md: 'markdown', log: 'log',
  }
  if (byExt[ext]) return byExt[ext]
  const head = text.slice(0, 400).trimStart()
  if (head.startsWith('{') || head.startsWith('[')) return 'json'
  if (/^(SELECT|INSERT|UPDATE|DELETE|CREATE)\b/i.test(head)) return 'sql'
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(head)) return 'log'
  return 'plain'
}

const TOKEN_RE = /(\/\/.*$|#.*$|--.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(\d+(?:\.\d+)?)\b|([A-Za-z_$][\w$]*)/g

export function highlightLine(line: string, language: Language): HighlightToken[] {
  if (language === 'plain' || language === 'auto' || line.length > 2000) {
    return [{ text: line, kind: 'plain' }]
  }
  const keywords = new Set(KEYWORDS[language] ?? [])
  const tokens: HighlightToken[] = []
  let last = 0
  for (const match of line.matchAll(TOKEN_RE)) {
    const index = match.index ?? 0
    if (index > last) tokens.push({ text: line.slice(last, index), kind: 'plain' })
    const [full, comment, str, num, word] = match
    if (comment && (language !== 'json')) tokens.push({ text: full, kind: 'comment' })
    else if (str) tokens.push({ text: full, kind: 'string' })
    else if (num) tokens.push({ text: full, kind: 'number' })
    else if (word && keywords.has(word)) tokens.push({ text: full, kind: 'keyword' })
    else tokens.push({ text: full, kind: 'plain' })
    last = index + full.length
  }
  if (last < line.length) tokens.push({ text: line.slice(last), kind: 'plain' })
  return tokens.length ? tokens : [{ text: line, kind: 'plain' }]
}
