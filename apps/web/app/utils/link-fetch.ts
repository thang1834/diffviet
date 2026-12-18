// Shared link import (Walter 18/12): one pasted link loads content into
// a compare pane. GitHub blob/raw/commit/PR links are fetched by the
// browser directly from GitHub (optional token stays GitHub-only);
// any other public URL goes through the server /url-fetch endpoint
// when the backend is enabled. Extracted from the former standalone
// GitHub/URL page so every DiffTool pane can import from a link.
import { classifyDiffLink, extractChangedFiles, githubHeaders } from './github-url.ts'
import type { GitHubChangedFile } from './github-url.ts'

export const GITHUB_TOKEN_KEY = 'diffviet-github-token'

export type LinkFetchErrorCode = 'bad-link' | 'url-fetch-disabled' | 'github-http' | 'public'

export class LinkFetchError extends Error {
  code: LinkFetchErrorCode
  status?: number
  constructor(code: LinkFetchErrorCode, message: string, status?: number) {
    super(message)
    this.code = code
    this.status = status
  }
}

export interface PublicUrlContent {
  content: string
  contentType?: string
  size?: number
  finalUrl?: string
}

export type LinkFetchResult =
  | { type: 'content', text: string, name: string, sourceInfo: string }
  | { type: 'files', files: GitHubChangedFile[], sourceInfo: string }

export interface LinkFetchOptions {
  /** Server /url-fetch caller, or null when no backend is enabled. */
  fetchPublic: ((url: string) => Promise<PublicUrlContent>) | null
  /** Injectable for tests; defaults to global fetch. */
  fetchFn?: typeof fetch
}

function baseName(path: string): string {
  const clean = path.split(/[?#]/)[0] ?? ''
  const name = clean.split('/').filter(Boolean).pop()
  if (!name) return 'link.txt'
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}

async function githubFetchText(
  url: string,
  token: string,
  raw: boolean,
  fetchFn: typeof fetch,
): Promise<string> {
  const response = await fetchFn(url, { headers: githubHeaders(token, raw) })
  if (!response.ok) {
    throw new LinkFetchError('github-http', `GitHub HTTP ${response.status}`, response.status)
  }
  return response.text()
}

/**
 * Load one pasted link. File/public links resolve to content;
 * commit/PR links resolve to their changed-file list (the caller then
 * loads a picked file with fetchChangedFile).
 */
export async function fetchDiffLink(
  rawInput: string,
  token: string,
  options: LinkFetchOptions,
): Promise<LinkFetchResult> {
  const fetchFn = options.fetchFn ?? fetch
  const classified = classifyDiffLink(rawInput.trim())
  if (!classified) throw new LinkFetchError('bad-link', 'Not a usable link')
  if (classified.kind === 'public') {
    if (!options.fetchPublic) {
      throw new LinkFetchError('url-fetch-disabled', 'Public URL fetch needs the server')
    }
    let data: PublicUrlContent
    try {
      data = await options.fetchPublic(classified.url)
    } catch (err) {
      // Server SSRF rejections etc. are shown by the caller verbatim.
      const wrapped = new LinkFetchError('public', err instanceof Error ? err.message : String(err))
      wrapped.cause = err
      throw wrapped
    }
    return {
      type: 'content',
      text: data.content ?? '',
      name: baseName(data.finalUrl ?? classified.url),
      sourceInfo: [data.finalUrl, data.contentType, data.size !== undefined ? `${data.size} B` : '']
        .filter(Boolean).join(' · '),
    }
  }
  const link = classified.link
  if (link.kind === 'file') {
    // With a token, go through api.github.com contents (private repos);
    // without, raw.githubusercontent.com is enough for public repos.
    const url = token.trim() && link.apiContentsUrl ? link.apiContentsUrl : link.rawUrl!
    const text = await githubFetchText(url, token, !!token.trim(), fetchFn)
    return {
      type: 'content',
      text,
      name: baseName(link.path ?? ''),
      sourceInfo: `${link.owner}/${link.repo}@${link.ref} · ${link.path}`,
    }
  }
  const response = await fetchFn(link.apiFilesUrl!, { headers: githubHeaders(token, false) })
  if (!response.ok) {
    throw new LinkFetchError('github-http', `GitHub HTTP ${response.status}`, response.status)
  }
  const files = extractChangedFiles(await response.json())
  return {
    type: 'files',
    files,
    sourceInfo: `${link.owner}/${link.repo} · ${link.kind} ${link.id} · ${files.length} files`,
  }
}

/** Load one file picked from a commit/PR changed-file list. */
export async function fetchChangedFile(
  file: GitHubChangedFile,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ text: string, name: string, sourceInfo: string }> {
  const text = await githubFetchText(file.rawUrl, token, false, fetchFn)
  return { text, name: baseName(file.filename), sourceInfo: file.filename }
}
