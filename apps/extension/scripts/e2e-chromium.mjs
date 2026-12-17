// Load-unpacked e2e for the MV3 extension (#70) in real Chromium.
// Launches the system Chrome/Chromium with --load-extension, then over
// CDP verifies: service worker registered, context menus created
// (duplicate-id probe), side panel page diffs and reacts to storage
// writes (the context-menu flow's downstream), and the content script
// returns the page selection. Native context-menu clicking cannot be
// driven headlessly, so the menu handler itself is covered by the
// storage/side-panel chain it feeds plus the duplicate-id proof that
// the menus exist.
//
//   node apps/extension/scripts/e2e-chromium.mjs [--out /tmp/diffviet-ext-e2e]
//   CHROME_PATH=/path/to/chrome node apps/extension/scripts/e2e-chromium.mjs
//
// Note: chrome-headless-shell does not support extensions; use a full
// Chrome/Chromium build.
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Cdp, launchChrome, makeChecks } from '../../web/scripts/cdp.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const extDir = join(here, '..')
const outDir = process.argv.includes('--out')
  ? process.argv[process.argv.indexOf('--out') + 1]
  : '/tmp/diffviet-ext-e2e'
mkdirSync(outDir, { recursive: true })

// Sample page the "user" selects text on.
const sample = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(`<!doctype html><title>Trang mẫu</title>
    <p id="a">Điều 1: Bên A cung cấp dịch vụ tư vấn.</p>
    <p id="b">Điều 1: Bên A cung cấp dịch vụ tư vấn và đào tạo.</p>`)
})
await new Promise(resolve => sample.listen(0, '127.0.0.1', resolve))
const sampleUrl = `http://127.0.0.1:${sample.address().port}/`

const checks = makeChecks()
const { proc, wsUrl, browserVersion } = await launchChrome({
  extraArgs: [
    `--load-extension=${extDir}`,
    `--disable-extensions-except=${extDir}`,
  ],
})
console.log(`browser: ${browserVersion}, extension: ${extDir}`)
const cdp = await new Cdp(wsUrl).connect()

try {
  // Service worker target proves the unpacked extension loaded. Built-in
  // component extensions also run background.js workers, so identify
  // ours by manifest name.
  let swTarget
  let sw
  let manifest
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline && !swTarget) {
    const targets = await cdp.targets()
    for (const target of targets.filter(t =>
      t.type === 'service_worker' && t.url.includes('/background.js'))) {
      try {
        const sessionId = await cdp.attach(target.targetId)
        await cdp.send('Runtime.enable', {}, sessionId)
        const candidate = await cdp.evaluate(sessionId, `chrome.runtime.getManifest()`)
        if (candidate?.name?.startsWith('DiffViet')) {
          swTarget = target
          sw = sessionId
          manifest = candidate
          break
        }
      } catch { /* not ours / not ready */ }
    }
    if (!swTarget) await new Promise(resolve => setTimeout(resolve, 500))
  }
  checks.check('#70 extension service worker registered', Boolean(swTarget), swTarget?.url ?? 'none')
  if (!swTarget) throw new Error('extension did not load (headless-shell cannot run extensions)')
  const extId = new URL(swTarget.url).host
  checks.check('#70 manifest MV3 + side panel',
    manifest.manifest_version === 3 && manifest.side_panel?.default_path === 'sidepanel.html',
    `${manifest.name} ${manifest.version}`)

  // Context menus: creating the same id again must fail with a
  // duplicate-id error, proving background.js registered them.
  const menuProbe = await cdp.evaluate(sw, `
    new Promise(resolve => {
      chrome.contextMenus.create(
        { id: 'diffviet-select-left', title: 'probe', contexts: ['selection'] },
        () => resolve(chrome.runtime.lastError?.message ?? 'created'),
      )
    })`)
  checks.check('#70 context menus registered (duplicate id rejected)',
    /duplicate/i.test(menuProbe), menuProbe)

  const panelBehavior = await cdp.evaluate(sw,
    `chrome.sidePanel.getPanelBehavior().then(b => b.openPanelOnActionClick).catch(e => String(e))`)
  checks.check('#70 side panel opens on toolbar click', panelBehavior === true,
    String(panelBehavior))

  // Sample page + selection + content-script logic on the real DOM.
  const page = await cdp.newPage(sampleUrl)
  await cdp.waitFor(page.sessionId, `document.querySelector('#a')?.textContent.includes('tư vấn')`,
    { label: 'sample page' })
  const contentSource = readFileSync(join(extDir, 'content.js'), 'utf8')
  const selectionText = await cdp.evaluate(page.sessionId, `
    (() => {
      const range = document.createRange()
      range.selectNodeContents(document.querySelector('#b'))
      const sel = window.getSelection()
      sel.removeAllRanges()
      sel.addRange(range)
      // Capture the listener the content script registers, then invoke
      // it exactly as the service worker's tabs.sendMessage would.
      let listener
      window.chrome = { runtime: { onMessage: { addListener: fn => { listener = fn } } } }
      ;${contentSource}
      let response
      listener({ type: 'diffviet:getSelection' }, {}, r => { response = r })
      return response?.text ?? ''
    })()`)
  checks.check('#70 content script returns current selection',
    selectionText.includes('tư vấn và đào tạo'), selectionText)

  // Side panel page: type both sides, run diff, assert rendered rows.
  const panel = await cdp.newPage(`chrome-extension://${extId}/sidepanel.html`)
  await cdp.waitFor(panel.sessionId, `document.querySelector('#runDiff') !== null`,
    { label: 'side panel loaded' })
  await cdp.evaluate(panel.sessionId, `
    (() => {
      document.querySelector('#leftText').value = 'một\\nhai\\nba'
      document.querySelector('#rightText').value = 'một\\nHAI\\nba\\nbốn'
      document.querySelector('#runDiff').click()
      return true
    })()`)
  const stats = await cdp.waitFor(panel.sessionId,
    `document.querySelector('#stats').textContent`,
    { label: 'side panel stats' })
  const rowCount = await cdp.evaluate(panel.sessionId,
    `document.querySelectorAll('#diffBody tr').length`)
  checks.check('#70 side panel diff renders', rowCount >= 4 && stats.includes('Giống nhau'),
    `${rowCount} rows; ${stats}`)
  await cdp.screenshot(panel.sessionId, join(outDir, '70-sidepanel.png'))

  // Context-menu downstream: the menu handler writes storage; an open
  // panel must refresh live via chrome.storage.onChanged.
  await cdp.evaluate(sw, `
    chrome.storage.local.set({
      diffvietLeft: 'phía trái từ menu',
      diffvietRight: 'phía phải từ menu',
      diffvietUpdatedAt: Date.now(),
    })`)
  const panelLeft = await cdp.waitFor(panel.sessionId,
    `document.querySelector('#leftText').value === 'phía trái từ menu' && document.querySelector('#leftText').value`,
    { label: 'panel picks up storage write' })
  checks.check('#70 storage write (menu flow) refreshes open panel',
    panelLeft === 'phía trái từ menu', panelLeft)
  await cdp.screenshot(panel.sessionId, join(outDir, '70-sidepanel-menu.png'))
} finally {
  writeFileSync(join(outDir, 'e2e-extension.json'), JSON.stringify({
    browserVersion, checks: checks.results,
  }, null, 2))
  cdp.close()
  proc.kill()
  sample.close()
}

console.log(`\ne2e-extension: ${checks.results.length - checks.failed}/${checks.results.length} passed; artifacts in ${outDir}`)
process.exit(checks.failed ? 1 : 0)
