// PWA share target (feature #74): other apps share text/files INTO
// DiffViet. The manifest declares a POST multipart share_target; the
// service worker intercepts that POST (a static/prerendered host cannot
// receive it), stashes the payload in Cache Storage, and redirects to
// /share-target, which loads it into one side of the diff tool.
//
// The pure parsing/validation lives here so it is unit-testable without
// a browser; sw.js mirrors the cache key + limits (keep them in sync).
//
// Real-device verification needs HTTPS + an installed PWA (Android
// Chrome share sheet); that cannot be proven from this repo alone.

export const SHARE_CACHE = 'diffviet-share-target-v1'
export const SHARE_CACHE_KEY = '/__share-target/payload'
// Relative to the manifest URL so it resolves under any base path
// ('/' on a domain root, '/diffviet/' on GitHub Pages).
export const SHARE_TARGET_PATH = 'share-target'
/** Per-file cap, aligned with the web text limit (10 MB/side). */
export const MAX_SHARE_FILE_BYTES = 10 * 1024 * 1024
export const MAX_SHARE_TEXT_CHARS = 2_000_000

export interface SharedFile {
  name: string
  type: string
  size: number
  /** Text content when the file decoded as text; null for binary. */
  text: string | null
}

export interface SharedPayload {
  title: string
  text: string
  url: string
  files: SharedFile[]
  receivedAt: number
}

export interface ShareTargetManifest {
  action: string
  method: 'POST'
  enctype: 'multipart/form-data'
  params: {
    title: string
    text: string
    url: string
    files: { name: string, accept: string[] }[]
  }
}

/** The share_target block as declared in public/manifest.webmanifest. */
export const SHARE_TARGET_MANIFEST: ShareTargetManifest = {
  action: SHARE_TARGET_PATH,
  method: 'POST',
  enctype: 'multipart/form-data',
  params: {
    title: 'title',
    text: 'text',
    url: 'url',
    files: [{
      name: 'files',
      accept: ['text/*', '.txt', '.md', '.json', '.csv', '.log', '.xml', '.yaml', '.yml', '.ts', '.js', '.py', '.rs', '.go', '.java', '.c', '.cpp', '.html', '.css'],
    }],
  },
}

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'json', 'csv', 'log', 'xml', 'yaml', 'yml', 'toml', 'ini',
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'py', 'rs', 'go', 'java', 'c', 'h',
  'cpp', 'hpp', 'cs', 'php', 'rb', 'sh', 'html', 'css', 'sql', 'diff', 'patch',
])

export function looksLikeTextFile(name: string, type: string): boolean {
  if (type.startsWith('text/')) return true
  if (type === 'application/json' || type === 'application/xml') return true
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  return TEXT_EXTENSIONS.has(ext)
}

function cleanField(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, MAX_SHARE_TEXT_CHARS) : ''
}

/**
 * Normalize raw form fields (from FormData in the SW, or a plain object
 * in tests) into a SharedPayload. Oversized/binary files keep their
 * metadata with text=null so the UI can explain instead of dropping
 * them silently.
 */
export function parseShareFields(input: {
  title?: unknown
  text?: unknown
  url?: unknown
  files?: { name: string, type: string, size: number, text: string | null }[]
  receivedAt?: number
}): SharedPayload {
  const files = (input.files ?? []).map((file) => {
    const usable = file.text !== null
      && file.size <= MAX_SHARE_FILE_BYTES
      && looksLikeTextFile(file.name, file.type)
    return {
      name: file.name || 'shared.txt',
      type: file.type || 'text/plain',
      size: file.size,
      text: usable ? file.text!.slice(0, MAX_SHARE_TEXT_CHARS) : null,
    }
  })
  return {
    title: cleanField(input.title),
    text: cleanField(input.text),
    url: cleanField(input.url),
    files,
    receivedAt: input.receivedAt ?? Date.now(),
  }
}

export function isSharedPayload(value: unknown): value is SharedPayload {
  if (!value || typeof value !== 'object') return false
  const payload = value as Record<string, unknown>
  return typeof payload.title === 'string'
    && typeof payload.text === 'string'
    && typeof payload.url === 'string'
    && Array.isArray(payload.files)
}

/**
 * Decide what lands in the diff tool: first usable shared file wins,
 * else shared text (with title/url appended when present and not
 * already inside the text). Returns null when nothing usable arrived.
 */
export function sharePayloadToSideContent(
  payload: SharedPayload,
): { name: string, content: string } | null {
  const file = payload.files.find(entry => entry.text !== null)
  if (file) return { name: file.name, content: file.text! }
  const parts = [payload.title, payload.text, payload.url]
    .map(part => part.trim())
    .filter(Boolean)
    .filter((part, index, all) => all.indexOf(part) === index)
    .filter(part => part === payload.text.trim() || !payload.text.includes(part))
  if (!parts.length) return null
  return { name: payload.title.trim() || 'shared.txt', content: parts.join('\n') }
}

/** Validate the manifest share_target shape (used by tests + docs). */
export function validateShareTargetManifest(manifest: unknown): string[] {
  const errors: string[] = []
  const target = (manifest as { share_target?: Partial<ShareTargetManifest> } | null)?.share_target
  if (!target) return ['manifest has no share_target']
  if (target.action !== SHARE_TARGET_PATH) errors.push(`share_target.action must be ${SHARE_TARGET_PATH}`)
  if (target.method !== 'POST') errors.push('share_target.method must be POST (files need multipart)')
  if (target.enctype !== 'multipart/form-data') errors.push('share_target.enctype must be multipart/form-data')
  const params = target.params
  if (!params?.title || !params?.text || !params?.url) errors.push('share_target.params needs title/text/url')
  const fileParam = params?.files?.[0]
  if (!fileParam?.name || !fileParam.accept?.length) errors.push('share_target.params.files needs name + accept')
  return errors
}
