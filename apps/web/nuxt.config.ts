// DiffViet web — Nuxt 4, prerendered tool pages, client-side diff only.
// Phase 3 backend is optional: empty NUXT_PUBLIC_API_BASE_URL = backend off,
// account/share-sync UI says so and the free diff is unaffected. The API
// origin is baked in at build time (prerendered pages + CSP connect-src).
// No @types/node in this workspace; read env through globalThis.
const nodeEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}
const apiBaseUrl = (nodeEnv.NUXT_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '')
let apiOrigin = ''
try {
  apiOrigin = apiBaseUrl ? new URL(apiBaseUrl).origin : ''
} catch {
  apiOrigin = ''
}
// AI summary frame (#69): off unless NUXT_PUBLIC_AI_ENABLED=1. No provider
// is chosen in code; the operator sets label/kind/endpoint. A remote
// endpoint origin joins connect-src only when configured.
const aiEnabled = nodeEnv.NUXT_PUBLIC_AI_ENABLED === '1' ? '1' : ''
const aiEndpoint = (nodeEnv.NUXT_PUBLIC_AI_ENDPOINT ?? '').trim()
let aiOrigin = ''
try {
  aiOrigin = aiEnabled && aiEndpoint ? new URL(aiEndpoint).origin : ''
} catch {
  aiOrigin = ''
}
// Base path for subpath hosting (GitHub Pages project site serves under
// /diffviet/). Default '/' keeps local/desktop/VPS builds unchanged;
// the Pages workflow sets NUXT_APP_BASE_URL=/diffviet/.
const baseSegment = (nodeEnv.NUXT_APP_BASE_URL ?? '/').trim().replace(/^\/+|\/+$/g, '')
const appBaseUrl = baseSegment ? `/${baseSegment}/` : '/'
// Canonical origin for SEO meta (canonical/og:url/og:image, hreflang).
// Defaults to the live GitHub Pages project site; a deployment on its
// own domain sets NUXT_PUBLIC_SITE_URL at build time (no trailing
// slash needed). Keep in sync with DEFAULT_SITE_URL in app/utils/seo.ts
// and the static public/robots.txt + public/sitemap.xml.
const siteUrl = (nodeEnv.NUXT_PUBLIC_SITE_URL ?? '').trim().replace(/\/+$/, '')
  || 'https://thang1834.github.io/diffviet'
const ogImage = `${siteUrl}/icons/icon-512.png`
const csp = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' lets the Rust/WASM diff core (#68) compile; it does
  // not allow eval() of JavaScript strings.
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' https://api.github.com https://raw.githubusercontent.com https://github.com${apiOrigin ? ` ${apiOrigin}` : ''}${aiOrigin ? ` ${aiOrigin}` : ''}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

export default defineNuxtConfig({
  modules: ['@nuxt/ui'],
  runtimeConfig: {
    public: {
      apiBaseUrl,
      aiEnabled,
      aiProviderLabel: nodeEnv.NUXT_PUBLIC_AI_PROVIDER_LABEL ?? '',
      aiProviderKind: nodeEnv.NUXT_PUBLIC_AI_PROVIDER_KIND ?? '',
      aiEndpoint,
      siteUrl,
    },
  },
  css: ['~/assets/css/main.css'],
  ssr: true,
  compatibilityDate: '2026-12-17',
  app: {
    baseURL: appBaseUrl,
    head: {
      htmlAttrs: { lang: 'vi' },
      title: 'DiffViet — So sánh diff 100% tại trình duyệt',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'So sánh text, code, JSON, CSV ngay trong trình duyệt. Nội dung không rời khỏi máy của bạn, không cần tài khoản, có bỏ qua dấu tiếng Việt.' },
        { 'http-equiv': 'Content-Security-Policy', content: csp },
        { name: 'theme-color', content: '#0f766e' },
        // Social cards: per-page og:title/og:description/twitter:title/
        // twitter:description come from each page's useSeoMeta; the
        // site-wide type/name/image/card live here, og:url + canonical
        // are per-route in app.vue.
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'DiffViet' },
        { property: 'og:image', content: ogImage },
        { property: 'og:image:width', content: '512' },
        { property: 'og:image:height', content: '512' },
        { property: 'og:image:alt', content: 'DiffViet' },
        { name: 'twitter:card', content: 'summary' },
        { name: 'twitter:image', content: ogImage },
      ],
      link: [
        { rel: 'manifest', href: `${appBaseUrl}manifest.webmanifest` },
        { rel: 'icon', type: 'image/svg+xml', href: `${appBaseUrl}icons/icon.svg` },
        { rel: 'apple-touch-icon', href: `${appBaseUrl}icons/icon-192.png` },
      ],
    },
  },
  nitro: {
    prerender: {
      crawlLinks: true,
      routes: [
        '/', '/tools/text', '/tools/code', '/tools/json', '/tools/csv', '/tools/log', '/tools/markdown',
        '/tools/yaml', '/tools/xml', '/tools/excel', '/tools/pdf', '/tools/word', '/tools/powerpoint', '/tools/image', '/tools/folder',
        '/about', '/privacy', '/terms', '/account', '/share/new', '/team', '/admin', '/merge', '/tools/github-diff',
        // Desktop-only pages (#66/#67): prerendered so the Tauri shell
        // can load them offline; on plain web they explain the app is needed.
        '/desktop/sync', '/desktop/large',
        '/en', '/en/tools/text', '/en/tools/code', '/en/tools/json', '/en/tools/csv', '/en/tools/log', '/en/tools/markdown',
        '/en/tools/yaml', '/en/tools/xml', '/en/tools/excel', '/en/tools/pdf', '/en/tools/word', '/en/tools/powerpoint', '/en/tools/image', '/en/tools/folder',
        '/en/about', '/en/privacy', '/en/terms', '/en/account', '/en/share/new', '/en/team', '/en/admin', '/en/merge', '/en/tools/github-diff', '/en/desktop/sync', '/en/desktop/large',
        // Third locale zh (#73): home + tool pages prerendered; panels on
        // account/team/admin zh routes fall back to English strings.
        '/zh',
        '/zh/tools/text', '/zh/tools/code', '/zh/tools/json', '/zh/tools/csv', '/zh/tools/log', '/zh/tools/markdown',
        '/zh/tools/yaml', '/zh/tools/xml', '/zh/tools/excel', '/zh/tools/pdf', '/zh/tools/word', '/zh/tools/powerpoint', '/zh/tools/image', '/zh/tools/folder',
        '/zh/about', '/zh/privacy', '/zh/terms', '/zh/merge', '/zh/tools/github-diff', '/zh/desktop/sync', '/zh/desktop/large',
        // PWA share target landing (#74): the service worker intercepts the
        // POST and redirects here; the page itself is static.
        '/share-target',
        // Share viewer pages (/s/**, /en/s/**) are intentionally NOT
        // prerendered: they depend on the id + fragment key at runtime.
      ],
    },
    routeRules: {
      '/s/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
      '/en/s/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
      '/zh/s/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
      '/share-target': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
      '/**': {
        headers: {
          'Content-Security-Policy': csp,
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'X-Frame-Options': 'DENY',
          'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
        },
      },
    },
  },
  vite: {
    worker: { format: 'es' },
    build: { chunkSizeWarningLimit: 900 },
  },
  typescript: { strict: true },
})
