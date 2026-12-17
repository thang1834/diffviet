// DiffViet web — Nuxt 4, prerendered tool pages, client-side diff only.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

export default defineNuxtConfig({
  modules: ['@nuxt/ui'],
  css: ['~/assets/css/main.css'],
  ssr: true,
  compatibilityDate: '2026-12-17',
  app: {
    head: {
      htmlAttrs: { lang: 'vi' },
      title: 'DiffViet — So sánh diff 100% tại trình duyệt',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'So sánh text, code, JSON, CSV ngay trong trình duyệt. Nội dung không rời khỏi máy của bạn, không cần tài khoản, có bỏ qua dấu tiếng Việt.' },
        { 'http-equiv': 'Content-Security-Policy', content: csp },
        { name: 'theme-color', content: '#0f766e' },
      ],
      link: [
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'icon', type: 'image/svg+xml', href: '/icons/icon.svg' },
        { rel: 'apple-touch-icon', href: '/icons/icon-192.png' },
      ],
    },
  },
  nitro: {
    prerender: {
      crawlLinks: true,
      routes: [
        '/', '/tools/text', '/tools/code', '/tools/json', '/tools/csv', '/tools/log', '/tools/markdown',
        '/tools/yaml', '/tools/xml', '/tools/excel', '/tools/pdf', '/tools/word', '/tools/powerpoint', '/tools/image', '/tools/folder',
        '/about', '/privacy', '/terms',
        '/en', '/en/tools/text', '/en/tools/code', '/en/tools/json', '/en/tools/csv', '/en/tools/log', '/en/tools/markdown',
        '/en/tools/yaml', '/en/tools/xml', '/en/tools/excel', '/en/tools/pdf', '/en/tools/word', '/en/tools/powerpoint', '/en/tools/image', '/en/tools/folder',
        '/en/about', '/en/privacy', '/en/terms',
      ],
    },
    routeRules: {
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
