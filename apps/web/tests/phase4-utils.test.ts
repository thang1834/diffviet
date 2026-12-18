// Node unit tests for phase-4 web utils (merge3 fallback + GitHub URL
// parsing). Run from apps/web: npm run test:phase4
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { merge3Local, resolveMergeLocal, runMerge3, runResolveMerge } from '../app/utils/merge3.ts'
import { classifyDiffLink, extractChangedFiles, githubHeaders, parseGitHubUrl } from '../app/utils/github-url.ts'

test('merge3: non-overlapping edits merge cleanly', () => {
  const result = merge3Local(
    'a\nb\nc\nd',
    'A\nb\nc\nd',
    'a\nb\nc\nD',
  )
  assert.equal(result.conflicts.length, 0)
  assert.equal(result.mergedText, 'A\nb\nc\nD\n')
})

test('merge3: identical edits on both sides are not a conflict', () => {
  const result = merge3Local('a\nb', 'a\nB', 'a\nB')
  assert.equal(result.conflicts.length, 0)
  assert.equal(result.mergedText, 'a\nB\n')
})

test('merge3: overlapping different edits conflict and resolve per choice', () => {
  const result = merge3Local(
    'title\nrevenue 120\nend',
    'title\nrevenue 138\nend',
    'title\nrevenue 125\nend',
  )
  assert.equal(result.conflicts.length, 1)
  const conflict = result.conflicts[0]!
  assert.equal(conflict.base, 'revenue 120')
  assert.equal(conflict.ours, 'revenue 138')
  assert.equal(conflict.theirs, 'revenue 125')
  // Unresolved keeps git-style markers.
  assert.match(result.mergedText, /<<<<<<< ours/)
  assert.equal(
    resolveMergeLocal(result, { [conflict.id]: 'ours' }),
    'title\nrevenue 138\nend\n',
  )
  assert.equal(
    resolveMergeLocal(result, { [conflict.id]: 'theirs' }),
    'title\nrevenue 125\nend\n',
  )
  assert.equal(
    resolveMergeLocal(result, { [conflict.id]: 'base' }),
    'title\nrevenue 120\nend\n',
  )
})

test('merge3: insertion vs edit elsewhere, and runMerge3 adapter works', () => {
  const result = runMerge3('a\nb', 'a\ninserted\nb', 'a\nB')
  assert.equal(result.conflicts.length, 0)
  // diff-core preserves the inputs' (missing) trailing newline; the local
  // fallback always ends with one. Either is acceptable here.
  assert.equal(result.mergedText.replace(/\n$/, ''), 'a\ninserted\nB')
  assert.ok(result.source === 'local-fallback' || result.source === 'diff-core')
})

test('merge3: both insert different lines at same point conflicts', () => {
  const result = merge3Local('a\nb', 'a\nours-line\nb', 'a\ntheirs-line\nb')
  assert.equal(result.conflicts.length, 1)
  assert.equal(result.conflicts[0]!.ours, 'ours-line')
  assert.equal(result.conflicts[0]!.theirs, 'theirs-line')
})

test('github url: blob link becomes raw + api contents URLs', () => {
  const link = parseGitHubUrl('https://github.com/thang1834/diffviet/blob/main/docs/a b.md?plain=1#L3')
  assert.equal(link?.kind, 'file')
  assert.equal(link?.owner, 'thang1834')
  assert.equal(link?.repo, 'diffviet')
  assert.equal(link?.ref, 'main')
  assert.equal(link?.path, 'docs/a b.md')
  assert.equal(
    link?.rawUrl,
    'https://raw.githubusercontent.com/thang1834/diffviet/main/docs/a%20b.md',
  )
  assert.match(link?.apiContentsUrl ?? '', /^https:\/\/api\.github\.com\/repos\/thang1834\/diffviet\/contents\//)
})

test('github url: raw host, commit and pull links', () => {
  const raw = parseGitHubUrl('https://raw.githubusercontent.com/o/r/v1.0.0/src/x.ts')
  assert.equal(raw?.kind, 'file')
  assert.equal(raw?.ref, 'v1.0.0')
  assert.equal(raw?.path, 'src/x.ts')

  const commit = parseGitHubUrl('https://github.com/o/r/commit/abc123')
  assert.equal(commit?.kind, 'commit')
  assert.equal(commit?.apiFilesUrl, 'https://api.github.com/repos/o/r/commits/abc123')

  const pull = parseGitHubUrl('https://github.com/o/r/pull/42/files')
  assert.equal(pull?.kind, 'pull')
  assert.equal(pull?.id, '42')
  assert.match(pull?.apiFilesUrl ?? '', /\/pulls\/42\/files/)
})

test('github url: rejects non-GitHub and malformed links', () => {
  assert.equal(parseGitHubUrl('https://example.com/o/r/blob/main/x'), null)
  assert.equal(parseGitHubUrl('http://github.com/o/r/blob/main/x'), null)
  assert.equal(parseGitHubUrl('https://github.com/o/r'), null)
  assert.equal(parseGitHubUrl('not a url'), null)
})

test('github changed files + headers keep token GitHub-only', () => {
  const files = extractChangedFiles({
    files: [
      { filename: 'a.txt', raw_url: 'https://github.com/o/r/raw/sha/a.txt', status: 'modified' },
      { filename: 'b.txt' },
    ],
  })
  assert.deepEqual(files, [{
    filename: 'a.txt',
    rawUrl: 'https://github.com/o/r/raw/sha/a.txt',
    status: 'modified',
  }])
  assert.equal(githubHeaders('', true).Authorization, undefined)
  assert.equal(githubHeaders('secret-token', true).Authorization, 'Bearer secret-token')
  assert.match(githubHeaders('x', true).Accept, /raw/)
})

test('adapter: runMerge3 + runResolveMerge resolve a conflict end-to-end', () => {
  const result = runMerge3('x\n120\ny', 'x\n138\ny', 'x\n125\ny')
  assert.equal(result.conflicts.length, 1)
  const id = result.conflicts[0]!.id
  assert.equal(runResolveMerge(result, { [id]: 'theirs' }).replace(/\n$/, ''), 'x\n125\ny')
  assert.match(runResolveMerge(result, {}), /<<<<<<</)
})

test('classifyDiffLink: GitHub links vs public URLs vs junk', () => {
  assert.equal(classifyDiffLink('https://github.com/o/r/blob/main/x.txt')?.kind, 'github')
  assert.equal(classifyDiffLink('https://raw.githubusercontent.com/o/r/main/x.txt')?.kind, 'github')
  assert.equal(classifyDiffLink('https://github.com/o/r/pull/7')?.kind, 'github')
  assert.deepEqual(
    classifyDiffLink('https://example.com/file.txt'),
    { kind: 'public', url: 'https://example.com/file.txt' },
  )
  // A github.com link that is not blob/raw/commit/PR falls back to public.
  assert.equal(classifyDiffLink('https://github.com/o/r')?.kind, 'public')
  assert.equal(classifyDiffLink('not a url'), null)
  assert.equal(classifyDiffLink('ftp://example.com/x'), null)
  assert.equal(classifyDiffLink('https://localhost/x'), null)
  assert.equal(classifyDiffLink(''), null)
})

import { fetchChangedFile, fetchDiffLink, LinkFetchError } from '../app/utils/link-fetch.ts'

const okText = (body: string) => async () => new Response(body, { status: 200 })

test('link-fetch: GitHub file link loads content + file name', async () => {
  const seen: string[] = []
  const result = await fetchDiffLink('https://github.com/o/r/blob/main/docs/readme.md', '', {
    fetchPublic: null,
    fetchFn: (async (url: string) => { seen.push(url); return new Response('hello', { status: 200 }) }) as typeof fetch,
  })
  assert.deepEqual(seen, ['https://raw.githubusercontent.com/o/r/main/docs/readme.md'])
  assert.equal(result.type, 'content')
  if (result.type === 'content') {
    assert.equal(result.text, 'hello')
    assert.equal(result.name, 'readme.md')
  }
})

test('link-fetch: commit link lists files, picked file loads', async () => {
  const payload = { files: [{ filename: 'src/a.ts', raw_url: 'https://raw.example/a.ts', status: 'modified' }] }
  const result = await fetchDiffLink('https://github.com/o/r/commit/abc123', '', {
    fetchPublic: null,
    fetchFn: (async () => Response.json(payload)) as typeof fetch,
  })
  assert.equal(result.type, 'files')
  if (result.type === 'files') {
    const picked = await fetchChangedFile(result.files[0]!, '', okText('code') as typeof fetch)
    assert.equal(picked.text, 'code')
    assert.equal(picked.name, 'a.ts')
  }
})

test('link-fetch: public URL needs backend, bad link rejected', async () => {
  await assert.rejects(
    fetchDiffLink('https://example.com/file.txt', '', { fetchPublic: null }),
    (err: unknown) => err instanceof LinkFetchError && err.code === 'url-fetch-disabled',
  )
  const viaServer = await fetchDiffLink('https://example.com/file.txt', '', {
    fetchPublic: async url => ({ content: 'srv', finalUrl: url, size: 3 }),
  })
  assert.equal(viaServer.type === 'content' && viaServer.name, 'file.txt')
  await assert.rejects(
    fetchDiffLink('not a url', '', { fetchPublic: null }),
    (err: unknown) => err instanceof LinkFetchError && err.code === 'bad-link',
  )
})

import { detectStructuredKind } from '../app/utils/structured-compare.ts'
import { canonicalStructuredText } from '../../../packages/format-core/src/structured.ts'

test('structural: kind from language, file name, then content', () => {
  assert.equal(detectStructuredKind({ language: 'yaml', leftName: 'a.txt', rightName: '', left: '', right: '' }), 'yaml')
  assert.equal(detectStructuredKind({ language: 'plain', leftName: 'a.yml', rightName: '', left: '', right: '' }), 'yaml')
  assert.equal(detectStructuredKind({ language: 'auto', leftName: 'original.txt', rightName: '', left: '{"a":1}', right: '' }), 'json')
  assert.equal(detectStructuredKind({ language: 'auto', leftName: '', rightName: '', left: '<root/>', right: '' }), 'xml')
  assert.equal(detectStructuredKind({ language: 'plain', leftName: 'a.txt', rightName: '', left: 'hello', right: '' }), null)
})

test('structural: canonical ignores key order and formatting', () => {
  assert.equal(
    canonicalStructuredText('json', '{"b":2,"a":{"y":1,"x":2}}'),
    canonicalStructuredText('json', '{\n  "a": { "x": 2, "y": 1 },\n  "b": 2\n}'),
  )
  assert.equal(
    canonicalStructuredText('yaml', 'b: 2\na: 1\n'),
    canonicalStructuredText('yaml', 'a: 1\nb: 2\n'),
  )
  assert.throws(() => canonicalStructuredText('json', '{oops'))
})
