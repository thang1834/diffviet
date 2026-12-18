import { cryptoTools } from './crypto.ts'
import { convertTools } from './convert.ts'
import { devTools } from './dev.ts'
import type { ItTool } from './types.ts'

export type { ItTool, ToolField, ToolResult } from './types.ts'

// Diff tools already exist as full DiffViet frames; catalog entries link there.
const diffTools: ItTool[] = [
  { slug: 'text-diff', name: 'So sánh văn bản', desc: 'Diff hai hoặc nhiều bản văn bản/code, merge từng dòng.', category: 'So sánh', keywords: 'diff text compare so sánh', fields: [], link: '/tools/text' },
  { slug: 'json-diff', name: 'So sánh JSON', desc: 'Diff JSON theo cấu trúc, bỏ qua thứ tự khoá.', category: 'So sánh', keywords: 'diff json compare', fields: [], link: '/tools/json' },
]

export const IT_TOOLS: ItTool[] = [...diffTools, ...cryptoTools, ...convertTools, ...devTools]
  .sort((a, b) => a.category.localeCompare(b.category, 'vi') || a.name.localeCompare(b.name, 'vi'))
export const IT_CATEGORIES: string[] = [...new Set(IT_TOOLS.map(t => t.category))]
export function findItTool(slug: string): ItTool | undefined { return IT_TOOLS.find(t => t.slug === slug) }
