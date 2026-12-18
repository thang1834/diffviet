// Shared contract for the IT utility tools (clean-room implementations,
// feature ideas referenced from CorentinTh/it-tools, GPL-3.0 upstream).
export interface ToolField {
  key: string
  label: string
  type: 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'color' | 'file' | 'password'
  options?: { value: string, label: string }[]
  default?: string
  placeholder?: string
}
export interface ToolResult { output: string, html?: string, image?: string, download?: { name: string, href: string } }
export interface ItTool {
  slug: string
  name: string
  desc: string
  category: string
  keywords: string
  fields: ToolField[]
  actionLabel?: string
  link?: string // existing DiffViet page instead of own UI
  compute?: (v: Record<string, string>, file?: File | null) => Promise<ToolResult> | ToolResult
}
export const enc = new TextEncoder()
export const dec = new TextDecoder()
export function bytesToHex(b: Uint8Array): string { return [...b].map(x => x.toString(16).padStart(2, '0')).join('') }
export function bytesToBase64(b: Uint8Array): string { let s = ''; b.forEach(x => { s += String.fromCharCode(x) }); return btoa(s) }
export function base64ToBytes(s: string): Uint8Array { const bin = atob(s.replace(/\s/g, '')); return Uint8Array.from(bin, c => c.charCodeAt(0)) }
export function randomBytes(n: number): Uint8Array { return crypto.getRandomValues(new Uint8Array(n)) }
export function esc(s: string): string { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)) }
export async function loadScript(src: string): Promise<void> {
  if (document.querySelector(`script[src="${src}"]`)) return
  await new Promise<void>((resolve, reject) => { const el = document.createElement('script'); el.src = src; el.onload = () => resolve(); el.onerror = () => reject(new Error('Không tải được thư viện từ CDN')); document.head.appendChild(el) })
}
