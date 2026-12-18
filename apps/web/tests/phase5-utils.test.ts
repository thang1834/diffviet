// Node unit tests for phase-5 web utils: AI opt-in frame (#69), zh i18n
// fallback (#73), PWA share target parsing (#74), WASM ops conversion
// (#68, including the real built artifact in packages/diff-wasm/pkg).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  buildAiPayload,
  mockSummarize,
  resolveAiConfig,
  summarizeDiff,
} from '../app/utils/ai-summary.ts'
import { localeFromPath, localizedPath, messages, translate } from '../app/utils/i18n.ts'
import {
  SHARE_TARGET_MANIFEST,
  parseShareFields,
  sharePayloadToSideContent,
  validateShareTargetManifest,
} from '../app/utils/share-target.ts'
import {
  buildResultFromWasmOps,
  normalizedTextForWasm,
  parseWasmOutput,
} from '../app/utils/wasm-diff.ts'

// --- #69 AI opt-in frame ---------------------------------------------------

const samplePayload = () => buildAiPayload({
  leftName: 'a.txt',
  rightName: 'b.txt',
  stats: { added: 1, removed: 1, changed: 1, unchanged: 8, hunks: 2 },
  rows: [
    { type: 'equal', leftText: 'same', rightText: 'same' },
    { type: 'change', leftText: 'price 100', rightText: 'price 120' },
    { type: 'add', leftText: null, rightText: 'new line' },
    { type: 'remove', leftText: 'old line', rightText: null },
  ],
})

test('ai: disabled by default, provider never called', async () => {
  assert.equal(resolveAiConfig(undefined).enabled, false)
  assert.equal(resolveAiConfig({}).enabled, false)
  assert.equal(resolveAiConfig({ aiEnabled: 'true' }).enabled, false)
  let calls = 0
  const outcome = await summarizeDiff({
    config: resolveAiConfig(undefined),
    payload: samplePayload(),
    consent: true,
    provider: { label: 'x', kind: 'remote', summarize: async () => { calls++; return 'no' } },
  })
  assert.equal(outcome.status, 'disabled')
  assert.equal(calls, 0)
})

test('ai: enabled but no consent -> provider not called', async () => {
  const config = resolveAiConfig({ aiEnabled: '1', aiProviderKind: 'remote', aiProviderLabel: 'Example Provider', aiEndpoint: 'https://example.invalid/summarize' })
  assert.equal(config.enabled, true)
  let calls = 0
  const outcome = await summarizeDiff({
    config,
    payload: samplePayload(),
    consent: false,
    provider: { label: 'Example Provider', kind: 'remote', summarize: async () => { calls++; return 'no' } },
  })
  assert.equal(outcome.status, 'consent-required')
  if (outcome.status === 'consent-required') {
    assert.equal(outcome.providerLabel, 'Example Provider')
    assert.ok(outcome.payloadChars > 0)
    assert.equal(outcome.sampleLines, 4)
  }
  assert.equal(calls, 0)
})

test('ai: mock summary is deterministic, local and labelled', async () => {
  const payload = samplePayload()
  const first = mockSummarize(payload, 'vi')
  assert.equal(first, mockSummarize(payload, 'vi'))
  assert.match(first, /^\[Mock\]/)
  assert.match(first, /2 khối thay đổi/)
  assert.match(first, /\+1 dòng thêm, −1 dòng xoá, 1 dòng sửa/)
  const config = resolveAiConfig({ aiEnabled: '1' })
  assert.equal(config.providerKind, 'mock')
  const outcome = await summarizeDiff({ config, payload, consent: true })
  assert.equal(outcome.status, 'ok')
  if (outcome.status === 'ok') {
    assert.equal(outcome.providerKind, 'mock')
    assert.equal(outcome.summary, first)
  }
})

test('ai: payload caps sample lines and reports its size', () => {
  const rows = Array.from({ length: 200 }, (_, i) => ({
    type: 'add' as const, leftText: null, rightText: `line ${i} ${'x'.repeat(500)}`,
  }))
  const payload = buildAiPayload({
    leftName: 'a', rightName: 'b',
    stats: { added: 200, removed: 0, changed: 0, unchanged: 0, hunks: 1 },
    rows,
  })
  assert.equal(payload.sampleLines.length, 80)
  assert.ok(payload.sampleLines.every(line => line.length <= 243))
  assert.ok(payload.payloadChars > 0)
})

// --- #73 i18n zh -----------------------------------------------------------

test('i18n: zh main strings, fallback zh -> en -> vi', () => {
  assert.equal(translate('zh', 'compare'), '对比')
  assert.equal(translate('zh', 'original'), '原始版本')
  // shareTooLong is intentionally untranslated in zh: falls back to en.
  assert.equal('shareTooLong' in messages.zh, false)
  assert.equal(translate('zh', 'shareTooLong'), messages.en.shareTooLong)
  assert.equal(translate('vi', 'compare'), 'So sánh')
  assert.equal(translate('en', 'compare'), 'Compare')
})

test('i18n: locale from path and localized paths round-trip', () => {
  assert.equal(localeFromPath('/'), 'vi')
  assert.equal(localeFromPath('/tools/text'), 'vi')
  assert.equal(localeFromPath('/en'), 'en')
  assert.equal(localeFromPath('/en/tools/text'), 'en')
  assert.equal(localeFromPath('/zh'), 'zh')
  assert.equal(localeFromPath('/zh/tools/json'), 'zh')
  assert.equal(localizedPath('/', 'zh'), '/zh')
  assert.equal(localizedPath('/zh', 'vi'), '/')
  assert.equal(localizedPath('/en/tools/text', 'zh'), '/zh/tools/text')
  assert.equal(localizedPath('/zh/tools/text', 'en'), '/en/tools/text')
  assert.equal(localizedPath('/tools/text', 'vi'), '/tools/text')
})

// --- #74 share target ------------------------------------------------------

test('share: manifest share_target is valid and matches the util contract', () => {
  const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'))
  assert.deepEqual(validateShareTargetManifest(manifest), [])
  assert.deepEqual(manifest.share_target, SHARE_TARGET_MANIFEST)
  assert.ok(validateShareTargetManifest({}).length > 0)
  assert.ok(validateShareTargetManifest({ share_target: { action: '/x', method: 'GET' } }).length >= 3)
})

test('share: parse text/title/url payload into one side', () => {
  const payload = parseShareFields({ title: 'Ghi chú', text: 'nội dung', url: 'https://example.com', files: [] })
  assert.deepEqual(sharePayloadToSideContent(payload), {
    name: 'Ghi chú',
    content: 'Ghi chú\nnội dung\nhttps://example.com',
  })
  // URL already inside text is not duplicated.
  const embedded = parseShareFields({ text: 'xem https://example.com nhé', url: 'https://example.com' })
  assert.equal(sharePayloadToSideContent(embedded)?.content, 'xem https://example.com nhé')
  assert.equal(sharePayloadToSideContent(parseShareFields({})), null)
})

test('share: files win over text; binary/oversized keep metadata only', () => {
  const payload = parseShareFields({
    text: 'fallback',
    files: [
      { name: 'photo.png', type: 'image/png', size: 100, text: 'not really text' },
      { name: 'code.ts', type: '', size: 12, text: 'const a = 1\n' },
      { name: 'big.txt', type: 'text/plain', size: 11 * 1024 * 1024, text: 'x' },
    ],
  })
  assert.equal(payload.files[0]!.text, null)
  assert.equal(payload.files[2]!.text, null)
  assert.deepEqual(sharePayloadToSideContent(payload), { name: 'code.ts', content: 'const a = 1\n' })
})

// --- #68 WASM ops conversion + real artifact -------------------------------

test('wasm-diff: ops become rows/hunks/stats with word refinement', () => {
  const output = parseWasmOutput(JSON.stringify({
    algorithm: 'histogram',
    ops: [
      { tag: 'equal', oldStart: 0, oldLen: 1, newStart: 0, newLen: 1 },
      { tag: 'replace', oldStart: 1, oldLen: 1, newStart: 1, newLen: 1 },
      { tag: 'insert', oldStart: 2, oldLen: 0, newStart: 2, newLen: 1 },
    ],
    hunks: [{ oldStart: 1, oldCount: 1, newStart: 1, newCount: 2 }],
    stats: { added: 2, removed: 1, unchanged: 1, hunks: 1 },
  }))
  const result = buildResultFromWasmOps('title\nprice 100', 'title\nprice 120\nextra', {}, output)
  // Change row and added row are separate merge blocks (same as diff-core).
  assert.deepEqual(result.stats, { added: 1, removed: 0, changed: 1, unchanged: 1, hunks: 2 })
  const change = result.rows.find(row => row.type === 'change')!
  assert.equal(change.hunkId, 0)
  assert.ok(change.leftSegments.some(seg => seg.changed && seg.text.includes('100')))
  assert.ok(change.rightSegments.some(seg => seg.changed && seg.text.includes('120')))
  assert.ok(change.leftSegments.some(seg => !seg.changed && seg.text.includes('price')))
})

test('wasm-diff: duplicated equal lines realign into a change pair', () => {
  // Ops as the WASM engine emits them for aaa/a/a/a -> a/b/a/a/a:
  // delete aaa, keep a, insert b+a, keep a/a. The slide must turn this
  // into change aaa->a plus add b, same as the jsdiff path.
  const output = parseWasmOutput(JSON.stringify({
    algorithm: 'patience',
    ops: [
      { tag: 'delete', oldStart: 0, oldLen: 1, newStart: 0, newLen: 0 },
      { tag: 'equal', oldStart: 1, oldLen: 1, newStart: 0, newLen: 1 },
      { tag: 'insert', oldStart: 2, oldLen: 0, newStart: 1, newLen: 2 },
      { tag: 'equal', oldStart: 2, oldLen: 2, newStart: 3, newLen: 2 },
    ],
    hunks: [],
    stats: { added: 2, removed: 1, unchanged: 3, hunks: 2 },
  }))
  const result = buildResultFromWasmOps('aaa\na\na\na', 'a\nb\na\na\na', {}, output)
  assert.deepEqual(
    result.rows.map(row => [row.type, row.leftText, row.rightText]),
    [
      ['change', 'aaa', 'a'],
      ['add', null, 'b'],
      ['equal', 'a', 'a'],
      ['equal', 'a', 'a'],
      ['equal', 'a', 'a'],
    ],
  )
  assert.deepEqual(
    [result.stats.changed, result.stats.added, result.stats.removed, result.stats.hunks],
    [1, 1, 0, 2],
  )
})

test('wasm-diff: normalization honours ignore options; bad ops throw', () => {
  const options = { ignoreVietnameseDiacritics: true, ignoreCase: true }
  assert.equal(normalizedTextForWasm('Tiếng Việt\nABC', options), 'tieng viet\nabc\n')
  assert.throws(() => buildResultFromWasmOps('a\nb', 'a', {}, {
    algorithm: 'myers',
    ops: [{ tag: 'equal', oldStart: 0, oldLen: 1, newStart: 0, newLen: 1 }],
    hunks: [],
    stats: { added: 0, removed: 0, unchanged: 1, hunks: 0 },
  }), /do not tile/)
})

test('wasm-diff: built artifact loads and diffs (myers/patience/histogram)', async () => {
  const pkg = new URL('../../../packages/diff-wasm/pkg/', import.meta.url)
  const glue = await import(new URL('diff_wasm.js', pkg).href)
  await glue.default({ module_or_path: readFileSync(new URL('diff_wasm_bg.wasm', pkg)) })
  assert.equal(glue.version(), '1.0.0')
  for (const algorithm of ['myers', 'patience', 'histogram']) {
    const output = parseWasmOutput(glue.diff_lines('a\nb\nc\n', 'a\nB\nc\nd\n', algorithm, 2000))
    assert.equal(output.algorithm, algorithm)
    assert.deepEqual(output.stats, { added: 2, removed: 1, unchanged: 2, hunks: 2 })
    const result = buildResultFromWasmOps('a\nb\nc', 'a\nB\nc\nd', {}, output)
    assert.equal(result.stats.changed, 1)
    assert.equal(result.stats.added, 1)
  }
  assert.throws(() => glue.diff_lines('a\n', 'b\n', 'nope', 0))
})
