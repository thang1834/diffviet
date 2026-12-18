// Registers the hand-written service worker (feature #4). A custom worker
// was chosen over a PWA module to keep the build surface small and the
// caching rules auditable: app shell cache-first, navigations network-first
// with offline fallback, no caching of user content (there is none on the
// network by design).
export default defineNuxtPlugin(() => {
  if (!('serviceWorker' in navigator)) return
  // Respect the deployment base path (GitHub Pages: /diffviet/) so the
  // worker registers under the app scope, not the domain root.
  const baseURL = useRuntimeConfig().app.baseURL
  // When a newly deployed worker takes over a page that was loaded with
  // the previous bundle, reload once so the user sees the new version
  // without a hard refresh. Guarded: only when this page already had a
  // controller (not first install) and at most once per 30 seconds, so
  // it can never loop but later deploys in the same tab still apply.
  if (navigator.serviceWorker.controller) {
    let reloading = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return
      try {
        const last = Number(sessionStorage.getItem('diffviet-sw-reloaded') ?? 0)
        if (Date.now() - last < 30_000) return
        sessionStorage.setItem('diffviet-sw-reloaded', String(Date.now()))
      } catch { /* storage unavailable: still reload once via flag */ }
      reloading = true
      window.location.reload()
    })
  }
  const register = () => {
    // updateViaCache 'none': always fetch sw.js fresh instead of the
    // HTTP cache (GitHub Pages holds it ~10 minutes), so a deploy is
    // detected on the next visit rather than after cache expiry.
    navigator.serviceWorker.register(`${baseURL}sw.js`, { scope: baseURL, updateViaCache: 'none' })
      .then(registration => registration.update())
      .catch(() => {
        // Offline support is progressive enhancement; the tool still works.
      })
  }
  // Hydration can finish after the window load event (async chunks);
  // waiting for `load` unconditionally would then never register the
  // worker — which also breaks the PWA share target (#74), since the
  // share POST is intercepted by this SW. Register immediately when the
  // document is already complete.
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
})
