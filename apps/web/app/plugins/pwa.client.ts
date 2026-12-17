// Registers the hand-written service worker (feature #4). A custom worker
// was chosen over a PWA module to keep the build surface small and the
// caching rules auditable: app shell cache-first, navigations network-first
// with offline fallback, no caching of user content (there is none on the
// network by design).
export default defineNuxtPlugin(() => {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Offline support is progressive enhancement; the tool still works.
      })
    })
  }
})
