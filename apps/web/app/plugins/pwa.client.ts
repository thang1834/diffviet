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
  const register = () => {
    navigator.serviceWorker.register(`${baseURL}sw.js`, { scope: baseURL }).catch(() => {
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
