// SEO slice for the GitHub Pages build: canonical/OG URL helpers plus
// the static robots.txt/sitemap.xml shipped from apps/web/public.
// The sitemap must list exactly the public, indexable routes (home,
// tool landings, merge, GitHub diff, info and desktop pages) in all
// three locales — account/admin/team/share routes stay out.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { canonicalUrl, DEFAULT_SITE_URL, isNoindexPath, normalizeSiteUrl, ogImageUrl } from '../app/utils/seo.ts'
import { TOOL_PAGES } from '../app/utils/tools.ts'

const publicFile = (name: string) =>
  readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8')

test('seo: site url defaults to the Pages origin, override is trimmed', () => {
  assert.equal(DEFAULT_SITE_URL, 'https://thang1834.github.io/diffviet')
  assert.equal(normalizeSiteUrl(undefined), DEFAULT_SITE_URL)
  assert.equal(normalizeSiteUrl('  '), DEFAULT_SITE_URL)
  assert.equal(normalizeSiteUrl('https://diffviet.example.com/'), 'https://diffviet.example.com')
})

test('seo: canonical urls are absolute with trailing slash under /diffviet/', () => {
  assert.equal(canonicalUrl(undefined, '/'), 'https://thang1834.github.io/diffviet/')
  assert.equal(canonicalUrl(undefined, '/tools/json'), 'https://thang1834.github.io/diffviet/tools/json/')
  assert.equal(canonicalUrl(undefined, '/en/tools/json/'), 'https://thang1834.github.io/diffviet/en/tools/json/')
  assert.equal(canonicalUrl(undefined, '/zh'), 'https://thang1834.github.io/diffviet/zh/')
  assert.equal(canonicalUrl(undefined, '/merge?x=1#frag'), 'https://thang1834.github.io/diffviet/merge/')
  assert.equal(ogImageUrl(undefined), 'https://thang1834.github.io/diffviet/icons/icon-512.png')
})

test('seo: account/admin/team/share routes are noindex in every locale', () => {
  for (const path of ['/account', '/en/admin', '/zh/team', '/share/new', '/en/share-target', '/s/abc', '/zh/s/abc']) {
    assert.equal(isNoindexPath(path), true, path)
  }
  for (const path of ['/', '/en', '/tools/json', '/zh/tools/text', '/merge', '/about', '/desktop/sync']) {
    assert.equal(isNoindexPath(path), false, path)
  }
})

test('seo: sitemap lists exactly the public routes in vi/en/zh', () => {
  const sitemap = publicFile('sitemap.xml')
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]!)
  const publicPaths = [
    '',
    ...TOOL_PAGES.map(tool => `/tools/${tool.slug}`),
    '/merge',
    '/tools/github-diff',
    '/about',
    '/privacy',
    '/terms',
    '/desktop/sync',
    '/desktop/large',
  ]
  const expected = ['', '/en', '/zh'].flatMap(prefix =>
    publicPaths.map(path => canonicalUrl(undefined, `${prefix}${path}` || '/')),
  )
  assert.equal(locs.length, expected.length)
  assert.deepEqual(new Set(locs), new Set(expected))
  for (const loc of locs) {
    assert.ok(!/\/(account|admin|team|share|s)\//.test(loc), loc)
  }
  // Every entry carries hreflang alternates for the three locales.
  assert.equal([...sitemap.matchAll(/hreflang="vi"/g)].length, locs.length)
  assert.equal([...sitemap.matchAll(/hreflang="en"/g)].length, locs.length)
  assert.equal([...sitemap.matchAll(/hreflang="zh"/g)].length, locs.length)
  assert.equal([...sitemap.matchAll(/hreflang="x-default"/g)].length, locs.length)
})

test('seo: robots.txt allows the site, blocks private routes, names the sitemap', () => {
  const robots = publicFile('robots.txt')
  assert.match(robots, /^User-agent: \*$/m)
  assert.match(robots, /^Allow: \/diffviet\/$/m)
  assert.match(robots, /^Sitemap: https:\/\/thang1834\.github\.io\/diffviet\/sitemap\.xml$/m)
  for (const path of ['/diffviet/account/', '/diffviet/admin/', '/diffviet/team/', '/diffviet/share/', '/diffviet/s/']) {
    assert.ok(robots.includes(`Disallow: ${path}`), path)
  }
})
