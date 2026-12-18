// DiffViet service worker — offline app shell (feature #4).
// Strategy: navigations and non-hashed assets network-first (bypassing the
// HTTP cache, which on GitHub Pages holds HTML for ~10 minutes and would
// keep pointing at the previous bundle) with cache fallback; hashed
// _nuxt assets stale-while-revalidate (immutable names). A new worker
// skipWaiting + clients.claim and the page reloads once on
// controllerchange, so a deploy is visible without a hard refresh.
// User diff content is never fetched
// over the network, so nothing private can enter this cache.
const CACHE = 'diffviet-shell-v6'
// PWA share target (#74): keep in sync with app/utils/share-target.ts.
const SHARE_CACHE = 'diffviet-share-target-v1'
const SHARE_CACHE_KEY = '/__share-target/payload'
const MAX_SHARE_FILE_BYTES = 10 * 1024 * 1024
// Deployment base derived from the worker's own URL: '/' at a domain
// root, '/diffviet/' on the GitHub Pages project site.
const BASE = self.location.pathname.replace(/sw\.js$/, '')
const SHELL = [BASE, `${BASE}manifest.webmanifest`, `${BASE}icons/icon.svg`, `${BASE}icons/icon-192.png`, `${BASE}icons/icon-512.png`]

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE && key !== SHARE_CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

// Share target POST (#74): the OS share sheet POSTs multipart form data
// here; a static host cannot receive it, so the SW stashes the payload in
// Cache Storage (on-device only) and redirects to the landing page,
// which loads it into one side of the diff tool and deletes the stash.
async function handleShareTarget(request) {
  const form = await request.formData()
  const files = []
  for (const entry of form.getAll('files')) {
    if (!entry || typeof entry === 'string') continue
    let text = null
    if (entry.size <= MAX_SHARE_FILE_BYTES) {
      try {
        text = await entry.text()
      } catch {
        text = null
      }
    }
    files.push({ name: entry.name, type: entry.type, size: entry.size, text })
  }
  const payload = {
    title: String(form.get('title') ?? ''),
    text: String(form.get('text') ?? ''),
    url: String(form.get('url') ?? ''),
    files,
    receivedAt: Date.now(),
  }
  const cache = await caches.open(SHARE_CACHE)
  await cache.put(
    SHARE_CACHE_KEY,
    new Response(JSON.stringify(payload), { headers: { 'content-type': 'application/json' } }),
  )
  return Response.redirect(`${BASE}share-target?shared=1`, 303)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method === 'POST' && url.origin === self.location.origin && url.pathname === `${BASE}share-target`) {
    event.respondWith(handleShareTarget(request).catch(() => Response.redirect(`${BASE}share-target?shared=error`, 303)))
    return
  }
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  // Phase 3: never cache API responses (profile/shares/history blobs) and
  // never cache account/share navigations.
  if (url.pathname.startsWith(`${BASE}api/`)) return
  const appPath = url.pathname.startsWith(BASE) ? `/${url.pathname.slice(BASE.length)}` : url.pathname
  const privatePage = /^\/(en\/|zh\/)?(account|s\/|share\/)/.test(appPath) || appPath === '/share-target'
  if (request.mode === 'navigate') {
    if (privatePage) return
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put(request, copy))
          return response
        })
        .catch(() => caches.match(request).then(cached => cached ?? caches.match(BASE))),
    )
    return
  }
  const hashedAsset = url.pathname.startsWith(`${BASE}_nuxt/`)
  if (!hashedAsset) {
    // Samples/manifest/icons keep stable URLs across deploys, so they must
    // not be served stale: network-first, cache only as offline fallback.
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE).then(cache => cache.put(request, copy))
          }
          return response
        })
        .catch(() => caches.match(request)),
    )
    return
  }
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put(request, copy))
        }
        return response
      }).catch(() => cached)
      return cached ?? network
    }),
  )
})
