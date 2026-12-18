// SEO slice for the GitHub Pages build: canonical/OG URL helpers plus
// the static robots.txt/sitemap.xml shipped from apps/web/public.
// The sitemap must list exactly the public, indexable routes (home,
// tool landings, GitHub diff, info and desktop pages) in all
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
  assert.equal(canonicalUrl(undefined, '/terms?x=1#frag'), 'https://thang1834.github.io/diffviet/terms/')
  assert.equal(ogImageUrl(undefined), 'https://thang1834.github.io/diffviet/icons/icon-512.png')
})

test('seo: account/admin/team/share routes are noindex in every locale', () => {
  for (const path of ['/account', '/en/admin', '/zh/team', '/share/new', '/en/share-target', '/s/abc', '/zh/s/abc']) {
    assert.equal(isNoindexPath(path), true, path)
  }
  for (const path of ['/', '/en', '/tools/json', '/zh/tools/text', '/terms', '/desktop/sync']) {
    assert.equal(isNoindexPath(path), false, path)
  }
})

test('seo: sitemap lists exactly the public routes in vi/en/zh', () => {
  const sitemap = publicFile('sitemap.xml')
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]!)
  const publicPaths = [
    '',
    ...TOOL_PAGES.map(tool => `/tools/${tool.slug}`),
    '/terms',
    '/desktop/sync',
    '/desktop/large',
  ]
  const itToolSlugs = ['ascii-text-drawer', 'base64-file-converter', 'base64-string-converter', 'basic-auth-generator', 'bcrypt', 'benchmark-builder', 'bip39-generator', 'camera-recorder', 'case-converter', 'chmod-calculator', 'chronometer', 'color-converter', 'crontab-generator', 'date-time-converter', 'device-information', 'docker-run-to-docker-compose-converter', 'email-normalizer', 'emoji-picker', 'encryption', 'eta-calculator', 'git-memo', 'hash-text', 'hmac-generator', 'html-entities', 'html-wysiwyg-editor', 'http-status-codes', 'iban-validator-and-parser', 'integer-base-converter', 'ipv4-address-converter', 'ipv4-range-expander', 'ipv4-subnet-calculator', 'ipv6-ula-generator', 'json-diff', 'json-minify', 'json-to-csv', 'json-to-toml', 'json-to-xml', 'json-to-yaml-converter', 'json-viewer', 'jwt-parser', 'keycode-info', 'list-converter', 'lorem-ipsum-generator', 'mac-address-generator', 'mac-address-lookup', 'markdown-to-html', 'math-evaluator', 'meta-tag-generator', 'mime-types', 'numeronym-generator', 'otp-code-generator-and-validator', 'password-strength-analyser', 'pdf-signature-checker', 'percentage-calculator', 'phone-parser-and-formatter', 'qr-code-generator', 'random-port-generator', 'regex-memo', 'regex-tester', 'roman-numeral-converter', 'rsa-key-pair-generator', 'safelink-decoder', 'slugify-string', 'sql-prettify', 'string-obfuscator', 'svg-placeholder-generator', 'temperature-converter', 'text-diff', 'text-statistics', 'text-to-binary', 'text-to-nato-alphabet', 'text-to-unicode', 'token-generator', 'typing-svg-generator', 'toml-to-json', 'toml-to-yaml', 'ulid-generator', 'url-encoder', 'url-parser', 'user-agent-parser', 'uuid-generator', 'wifi-qr-code-generator', 'xml-formatter', 'xml-to-json', 'yaml-to-json-converter', 'yaml-to-toml', 'yaml-viewer']
  const expected = [
    ...['', '/en', '/zh'].flatMap(prefix =>
      publicPaths.map(path => canonicalUrl(undefined, `${prefix}${path}` || '/')),
    ),
    canonicalUrl(undefined, '/cong-cu'),
    ...itToolSlugs.filter(slug => slug !== 'text-diff' && slug !== 'json-diff').map(slug => canonicalUrl(undefined, `/cong-cu/${slug}`)),
  ]
  assert.equal(locs.length, expected.length)
  assert.deepEqual(new Set(locs), new Set(expected))
  for (const loc of locs) {
    assert.ok(!/\/(account|admin|team|share|s)\//.test(loc), loc)
  }
  // Every entry carries hreflang alternates for the three locales.
  assert.equal([...sitemap.matchAll(/hreflang="vi"/g)].length, locs.length)
  assert.equal([...sitemap.matchAll(/hreflang="en"/g)].length, locs.length - 86)
  assert.equal([...sitemap.matchAll(/hreflang="zh"/g)].length, locs.length - 86)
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
