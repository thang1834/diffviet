// SEO URL helpers for the static web build.
//
// The only deployed web origin today is the GitHub Pages project site
// (base path /diffviet/), so that is the default canonical origin.
// Deployments on another origin (custom domain, VPS) override it at
// build time with NUXT_PUBLIC_SITE_URL; see nuxt.config.ts. Canonical
// URLs use the trailing-slash form because the prerendered output is
// one index.html per route and Pages 301-redirects the slash-less form.

export const DEFAULT_SITE_URL = 'https://thang1834.github.io/diffviet'

/** Trim whitespace/trailing slashes; fall back to the Pages origin. */
export function normalizeSiteUrl(value: string | undefined | null): string {
  const trimmed = (value ?? '').trim().replace(/\/+$/, '')
  return trimmed || DEFAULT_SITE_URL
}

/** Absolute canonical URL for a route path, trailing slash included. */
export function canonicalUrl(siteUrl: string | undefined | null, routePath: string): string {
  const origin = normalizeSiteUrl(siteUrl)
  const path = routePath.split(/[?#]/)[0]!.replace(/\/{2,}/g, '/')
  const withSlash = path === '' || path === '/'
    ? '/'
    : `${path.startsWith('/') ? '' : '/'}${path.replace(/\/+$/, '')}/`
  return `${origin}${withSlash}`
}

/** Absolute URL of the social-share image (512x512 app icon). */
export function ogImageUrl(siteUrl: string | undefined | null): string {
  return `${normalizeSiteUrl(siteUrl)}/icons/icon-512.png`
}

// Routes that must never be indexed or listed in the sitemap: account,
// admin, team, share creation/viewer and the PWA share target, in every
// locale. These pages also carry a robots noindex meta (or X-Robots-Tag
// where the server can set headers); canonical/og:url are omitted.
const NOINDEX_SEGMENTS = ['account', 'admin', 'team', 'share', 'share-target', 's']

export function isNoindexPath(routePath: string): boolean {
  const segments = routePath.split(/[?#]/)[0]!.split('/').filter(Boolean)
  const bare = segments[0] === 'en' || segments[0] === 'zh' ? segments.slice(1) : segments
  return bare.length > 0 && NOINDEX_SEGMENTS.includes(bare[0]!)
}
