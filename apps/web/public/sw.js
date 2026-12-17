// DiffViet service worker — offline app shell (feature #4).
// Strategy: navigations network-first with cache fallback; static assets
// cache-first with background refresh. User diff content is never fetched
// over the network, so nothing private can enter this cache.
const CACHE = 'diffviet-shell-v2'
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  // Phase 3: never cache API responses (profile/shares/history blobs) and
  // never cache account/share navigations.
  if (url.pathname.startsWith('/api/')) return
  const privatePage = /^\/(en\/)?(account|s\/|share\/)/.test(url.pathname)
  if (request.mode === 'navigate') {
    if (privatePage) return
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cache.put(request, copy))
          return response
        })
        .catch(() => caches.match(request).then(cached => cached ?? caches.match('/'))),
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
