// Minimal Chrome DevTools Protocol client for the local e2e scripts
// (#70 extension, #74 PWA share target, #19/#32 browser checks).
// Zero dependencies: Node >= 22 global WebSocket + fetch, driving the
// system Chromium/Chrome. Playwright would also work, but this keeps
// the repo free of a browser-automation dependency for three scripts.
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/opt/meta-chromium/chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ].filter(Boolean)
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  try {
    return execFileSync('which', ['chromium'], { encoding: 'utf8' }).trim()
  } catch {
    throw new Error('No Chromium/Chrome found (set CHROME_PATH).')
  }
}

export async function launchChrome({ extraArgs = [], userDataDir } = {}) {
  const chromePath = findChrome()
  const profile = userDataDir ?? mkdtempSync(join(tmpdir(), 'diffviet-chrome-'))
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--window-size=1280,900',
  ]
  if (chromePath.includes('meta-chromium')) {
    // This Chromium build refuses to start without a WebGL domain
    // policy file + its SHA-256. The e2e pages are localhost-only and
    // need no WebGL, so allow a single unrelated registrable domain.
    const { createHash } = await import('node:crypto')
    const policy = 'hatch-webgl-allowed-domains-v1\nexample.com\n'
    const policyPath = join(profile, 'webgl-policy.txt')
    writeFileSync(policyPath, policy)
    args.push(
      `--hatch-webgl-allowed-domains-file=${policyPath}`,
      `--hatch-webgl-allowed-domains-sha256=${createHash('sha256').update(policy).digest('hex')}`,
    )
  }
  const proc = spawn(chromePath, [...args, ...extraArgs, 'about:blank'],
    { stdio: ['ignore', 'pipe', 'pipe'] })

  const wsUrl = await new Promise((resolve, reject) => {
    let buffer = ''
    const timer = setTimeout(() => reject(new Error(`Chrome did not start. stderr: ${buffer}`)), 30_000)
    proc.stderr.on('data', (chunk) => {
      buffer += chunk
      const match = buffer.match(/DevTools listening on (ws:\/\/\S+)/)
      if (match) {
        clearTimeout(timer)
        resolve(match[1])
      }
    })
    proc.on('exit', code => reject(new Error(`Chrome exited early (${code}). stderr: ${buffer}`)))
  })
  const version = await (await fetch(`http://${new URL(wsUrl).host}/json/version`)).json()
  return { proc, wsUrl, profile, browserVersion: version.Browser }
}

export class Cdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl
    this.seq = 0
    this.pending = new Map()
    this.listeners = new Map()
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl)
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id !== undefined) {
        const pending = this.pending.get(message.id)
        if (!pending) return
        this.pending.delete(message.id)
        if (message.error) pending.reject(new Error(`${message.error.message} (${message.error.code})`))
        else pending.resolve(message.result)
      } else {
        for (const listener of this.listeners.get(message.method) ?? []) {
          listener(message.params, message.sessionId)
        }
      }
    })
    return this
  }

  send(method, params = {}, sessionId) {
    const id = ++this.seq
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  }

  on(method, listener) {
    const list = this.listeners.get(method) ?? []
    list.push(listener)
    this.listeners.set(method, list)
  }

  async targets() {
    const { targetInfos } = await this.send('Target.getTargets')
    return targetInfos
  }

  async attach(targetId) {
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true })
    return sessionId
  }

  async newPage(url = 'about:blank') {
    const { targetId } = await this.send('Target.createTarget', { url })
    const sessionId = await this.attach(targetId)
    await this.send('Page.enable', {}, sessionId)
    await this.send('Runtime.enable', {}, sessionId)
    return { targetId, sessionId }
  }

  async evaluate(sessionId, expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    }, sessionId)
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails
      throw new Error(`evaluate failed: ${detail.exception?.description ?? detail.text}\n  in: ${expression.slice(0, 200)}`)
    }
    return result.result.value
  }

  /** Poll an expression until truthy; returns its value. */
  async waitFor(sessionId, expression, { timeoutMs = 20_000, label = expression } = {}) {
    const deadline = Date.now() + timeoutMs
    let lastError
    while (Date.now() < deadline) {
      try {
        const value = await this.evaluate(sessionId, expression)
        if (value) return value
      } catch (error) {
        lastError = error
      }
      await new Promise(resolve => setTimeout(resolve, 250))
    }
    throw new Error(`waitFor timed out: ${label}${lastError ? ` (last error: ${lastError.message})` : ''}`)
  }

  async navigate(sessionId, url) {
    await this.send('Page.navigate', { url }, sessionId)
    await this.waitFor(sessionId, `document.readyState === 'complete'`, { label: `load ${url}` })
  }

  async screenshot(sessionId, path) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' }, sessionId)
    writeFileSync(path, Buffer.from(data, 'base64'))
    return path
  }

  close() {
    try { this.ws?.close() } catch { /* already closed */ }
  }
}

/** Tiny assertion collector: every check is logged, failures set exit 1. */
export function makeChecks() {
  const results = []
  return {
    results,
    check(name, ok, detail = '') {
      results.push({ name, ok: Boolean(ok), detail: String(detail) })
      console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
      return Boolean(ok)
    },
    get failed() {
      return results.filter(r => !r.ok).length
    },
  }
}
