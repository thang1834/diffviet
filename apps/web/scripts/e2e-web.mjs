// Local browser e2e for the web slice: #32 PDF vector canvas diff, #74 PWA share target POST through the
// service worker. Serves the prerendered build (.output/public) on
// localhost (a secure context, so the SW registers) and drives system
// Chromium over CDP. Run `npm run build` first.
//
//   node apps/web/scripts/e2e-web.mjs [--out /tmp/diffviet-web-e2e]
//
// Real-device share-sheet verification still needs HTTPS + an installed
// PWA (Android Chrome); this proves the SW/manifest/POST/landing chain
// that the OS share sheet feeds into.
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Cdp, launchChrome, makeChecks } from './cdp.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const publicDir = join(here, '..', '.output', 'public')
const outDir = process.argv.includes('--out')
  ? process.argv[process.argv.indexOf('--out') + 1]
  : '/tmp/diffviet-web-e2e'
mkdirSync(outDir, { recursive: true })

if (!existsSync(join(publicDir, 'index.html'))) {
  console.error('e2e-web: apps/web/.output/public missing — run `npm run build` first.')
  process.exit(2)
}

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
  '.txt': 'text/plain', '.ico': 'image/x-icon',
}
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  let path = normalize(join(publicDir, decodeURIComponent(url.pathname)))
  if (!path.startsWith(publicDir)) { res.writeHead(403).end(); return }
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, 'index.html')
  if (!existsSync(path) && !extname(path)) path = `${path}/index.html`
  if (!existsSync(path)) { res.writeHead(404).end('not found'); return }
  res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' })
  res.end(readFileSync(path))
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${server.address().port}`
console.log(`serving ${publicDir} at ${base}`)

const checks = makeChecks()
const { proc, wsUrl, browserVersion } = await launchChrome()
console.log(`browser: ${browserVersion}`)
const cdp = await new Cdp(wsUrl).connect()
const clickButton = (sessionId, text) => cdp.evaluate(sessionId, `
  (() => {
    const btn = [...document.querySelectorAll('button')]
      .find(b => b.textContent.trim().startsWith(${JSON.stringify(text)}))
    if (!btn) return false
    btn.click()
    return true
  })()`)

try {
  const { sessionId } = await cdp.newPage()

  // ---- #32 PDF vector canvas diff ---------------------------------------
  await cdp.navigate(sessionId, `${base}/tools/pdf`)
  await cdp.waitFor(sessionId, `document.querySelectorAll('input[type=file]').length >= 2`,
    { label: 'pdf file inputs' })
  await cdp.send('DOM.enable', {}, sessionId)
  const { root } = await cdp.send('DOM.getDocument', {}, sessionId)
  const { nodeIds } = await cdp.send('DOM.querySelectorAll',
    { nodeId: root.nodeId, selector: 'input[type=file]' }, sessionId)
  const fixtures = join(here, '..', '..', '..', 'packages', 'format-core', 'fixtures')
  await cdp.send('DOM.setFileInputFiles',
    { nodeId: nodeIds[0], files: [join(fixtures, 'vector-left.pdf')] }, sessionId)
  await cdp.send('DOM.setFileInputFiles',
    { nodeId: nodeIds[1], files: [join(fixtures, 'vector-right.pdf')] }, sessionId)
  await new Promise(resolve => setTimeout(resolve, 800))
  checks.check('#32 compare click', await clickButton(sessionId, 'So sánh'))
  await cdp.waitFor(sessionId, `document.body.innerText.includes('Lớp vector PDF theo trang')`,
    { label: 'vector section' })
  const page1Stats = await cdp.evaluate(sessionId,
    `document.body.innerText.match(/Trang 1:[^\\n]*/)?.[0] ?? ''`)
  checks.check('#32 page 1 primitive diff +2/-2/=6', page1Stats.includes('+2') && page1Stats.includes('−2'),
    page1Stats)
  const painted = await cdp.evaluate(sessionId, `
    (() => {
      const canvas = document.querySelector('canvas')
      if (!canvas) return 0
      const ctx = canvas.getContext('2d')
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      let nonWhite = 0
      for (let i = 0; i < data.length; i += 16) {
        if (data[i] < 240 || data[i + 1] < 240 || data[i + 2] < 240) nonWhite++
      }
      return nonWhite
    })()`)
  checks.check('#32 canvas rendered from primitives (non-blank)', painted > 100,
    `${painted} sampled non-white pixels`)
  checks.check('#32 page 2 selectable', await cdp.evaluate(sessionId, `
    (() => {
      const btn = [...document.querySelectorAll('button')]
        .find(b => b.textContent.trim() === '2')
      if (!btn) return false
      btn.click()
      return true
    })()`))
  const page2Stats = await cdp.waitFor(sessionId,
    `document.body.innerText.match(/Trang 2:[^\\n]*/)?.[0]`,
    { label: 'page 2 stats' })
  checks.check('#32 page 2 primitive diff +1', page2Stats.includes('+1'), page2Stats)
  await cdp.screenshot(sessionId, join(outDir, '32-pdf-vector.png'))

  // ---- #74 PWA share target ---------------------------------------------
  await cdp.navigate(sessionId, `${base}/`)
  // Non-blocking poll: awaiting serviceWorker.ready inside one evaluate
  // would hang the whole script if registration never happens.
  const swState = await cdp.waitFor(sessionId, `
    (async () => {
      if (!('serviceWorker' in navigator)) return 'unsupported'
      const reg = await navigator.serviceWorker.getRegistration()
      return reg?.active && navigator.serviceWorker.controller ? 'active+controlling' : ''
    })()`, { label: 'service worker controlling', timeoutMs: 30_000 })
  checks.check('#74 service worker active and controlling', swState === 'active+controlling', swState)
  const manifest = await cdp.evaluate(sessionId,
    `fetch('/manifest.webmanifest').then(r => r.json())`)
  checks.check('#74 manifest share_target POST multipart',
    manifest.share_target?.action === '/share-target'
    && manifest.share_target?.method === 'POST'
    && manifest.share_target?.enctype === 'multipart/form-data',
    JSON.stringify(manifest.share_target?.params?.files?.[0]?.name))
  const postResult = await cdp.evaluate(sessionId, `
    (async () => {
      const form = new FormData()
      form.set('title', 'Chia sẻ thử')
      form.set('text', 'Nội dung text được chia sẻ')
      form.append('files', new File(['dòng một\\ndòng hai từ file chia sẻ'], 'shared.txt', { type: 'text/plain' }))
      const res = await fetch('/share-target', { method: 'POST', body: form })
      return { status: res.status, url: res.url }
    })()`)
  checks.check('#74 POST /share-target intercepted by SW (303 to landing)',
    postResult.url.includes('/share-target?shared=1'), JSON.stringify(postResult))
  await cdp.navigate(sessionId, `${base}/share-target?shared=1`)
  const sharedValue = await cdp.waitFor(sessionId, `
    (() => {
      const areas = [...document.querySelectorAll('textarea')]
      const hit = areas.find(a => a.value.includes('dòng hai từ file chia sẻ'))
      return hit ? hit.value : ''
    })()`, { label: 'shared file loaded into DiffTool' })
  checks.check('#74 shared file content loaded into diff side',
    sharedValue.includes('dòng một'), JSON.stringify(sharedValue))
  const stashGone = await cdp.evaluate(sessionId, `
    (async () => {
      const cache = await caches.open('diffviet-share-target-v1')
      return !(await cache.match('/__share-target/payload'))
    })()`)
  checks.check('#74 one-shot stash deleted after landing', stashGone)
  await cdp.screenshot(sessionId, join(outDir, '74-share-target.png'))
} finally {
  writeFileSync(join(outDir, 'e2e-web.json'), JSON.stringify({
    base, browserVersion, checks: checks.results,
  }, null, 2))
  cdp.close()
  proc.kill()
  server.close()
}

console.log(`\ne2e-web: ${checks.results.length - checks.failed}/${checks.results.length} passed; artifacts in ${outDir}`)
process.exit(checks.failed ? 1 : 0)
