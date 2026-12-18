// GitHub link parsing for the client-side GitHub diff tool (phase 4).
// Everything here is pure URL math: the browser fetches raw content
// directly from GitHub. A user-supplied token is only ever sent to
// api.github.com / raw.githubusercontent.com, never to the DiffViet
// server (the component keeps it in sessionStorage only).

export type GitHubLinkKind = 'file' | 'commit' | 'pull'

export interface GitHubLink {
  kind: GitHubLinkKind
  owner: string
  repo: string
  /** Branch/tag/sha for file links. */
  ref?: string
  /** Repo-relative file path for file links. */
  path?: string
  /** Commit sha or PR number for commit/pull links. */
  id?: string
  /** Direct raw content URL (file links, public repos). */
  rawUrl?: string
  /**
   * api.github.com contents URL returning raw bytes with
   * `Accept: application/vnd.github.raw+json` (file links; needed for
   * private repos because the token must go to api.github.com).
   */
  apiContentsUrl?: string
  /** api.github.com endpoint listing changed files (commit/pull links). */
  apiFilesUrl?: string
}

const SEGMENT = /^[A-Za-z0-9._-]+$/

function decodePath(segments: string[]): string {
  return segments.map(segment => decodeURIComponent(segment)).join('/')
}

function fileLink(owner: string, repo: string, ref: string, pathSegments: string[]): GitHubLink | null {
  if (!pathSegments.length) return null
  const path = decodePath(pathSegments)
  const encodedPath = path.split('/').map(encodeURIComponent).join('/')
  return {
    kind: 'file',
    owner,
    repo,
    ref,
    path,
    rawUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${encodedPath}`,
    apiContentsUrl: `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
  }
}

/**
 * Parse a GitHub blob/raw/commit/pull link. Returns null for anything
 * else so the UI can show a clear error instead of fetching blindly.
 * Note: for blob links the ref is taken as the first path segment after
 * /blob/ — branch names containing slashes are ambiguous in GitHub URLs
 * themselves; use the raw.githubusercontent.com form for those.
 */
export function parseGitHubUrl(input: string): GitHubLink | null {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  const segments = url.pathname.split('/').filter(Boolean)
  const [owner, repo] = segments
  if (!owner || !repo || !SEGMENT.test(owner) || !SEGMENT.test(repo.replace(/\.git$/, ''))) return null
  const cleanRepo = repo.replace(/\.git$/, '')

  if (url.hostname === 'raw.githubusercontent.com') {
    const [, , ref, ...path] = segments
    return ref ? fileLink(owner, cleanRepo, decodeURIComponent(ref), path) : null
  }
  if (url.hostname !== 'github.com' && url.hostname !== 'www.github.com') return null

  const action = segments[2]
  if ((action === 'blob' || action === 'raw') && segments[3]) {
    return fileLink(owner, cleanRepo, decodeURIComponent(segments[3]), segments.slice(4))
  }
  if (action === 'commit' && segments[3]) {
    const sha = segments[3]
    return {
      kind: 'commit',
      owner,
      repo: cleanRepo,
      id: sha,
      apiFilesUrl: `https://api.github.com/repos/${owner}/${cleanRepo}/commits/${encodeURIComponent(sha)}`,
    }
  }
  if (action === 'pull' && segments[3] && /^\d+$/.test(segments[3])) {
    return {
      kind: 'pull',
      owner,
      repo: cleanRepo,
      id: segments[3],
      apiFilesUrl: `https://api.github.com/repos/${owner}/${cleanRepo}/pulls/${segments[3]}/files?per_page=100`,
    }
  }
  return null
}

export interface GitHubChangedFile {
  filename: string
  rawUrl: string
  status?: string
}

/** Normalize api.github.com commit/pull file-list payloads. */
export function extractChangedFiles(data: unknown): GitHubChangedFile[] {
  const list = Array.isArray(data)
    ? data
    : (data as { files?: unknown } | null)?.files
  if (!Array.isArray(list)) return []
  const files: GitHubChangedFile[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const filename = typeof record.filename === 'string' ? record.filename : ''
    const rawUrl = typeof record.raw_url === 'string' ? record.raw_url : ''
    if (filename && rawUrl) {
      files.push({
        filename,
        rawUrl,
        ...(typeof record.status === 'string' ? { status: record.status } : {}),
      })
    }
  }
  return files
}

/** Headers for a direct-to-GitHub fetch; token stays GitHub-only. */
export function githubHeaders(token: string, raw: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
  }
  if (token.trim()) headers.Authorization = `Bearer ${token.trim()}`
  return headers
}

export type DiffLink =
  | { kind: 'github', link: GitHubLink }
  | { kind: 'public', url: string }

/**
 * Classify one pasted link for the single-input UI: a GitHub
 * blob/raw/commit/PR link is fetched by the browser directly; any other
 * http(s) URL is a public URL for the server /url-fetch endpoint.
 * Returns null while the text is not a usable link yet.
 */
export function classifyDiffLink(input: string): DiffLink | null {
  const link = parseGitHubUrl(input)
  if (link) return { kind: 'github', link }
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (!url.hostname.includes('.')) return null
  return { kind: 'public', url: url.toString() }
}
