import assert from 'node:assert/strict'
import { test } from 'node:test'
import { IT_TOOLS } from '../app/utils/it-tools/index.ts'

test('it-tools: catalog has 86 unique tools with compute or link', () => {
  assert.equal(IT_TOOLS.length, 86)
  assert.equal(new Set(IT_TOOLS.map(t => t.slug)).size, 86)
  for (const t of IT_TOOLS) assert.ok(t.compute || t.link, t.slug)
})
test('it-tools: sample computes work', async () => {
  const by = (slug: string) => IT_TOOLS.find(t => t.slug === slug)!
  const vals = (slug: string, extra: Record<string, string> = {}) => Object.fromEntries([...by(slug).fields.map(f => [f.key, f.default ?? f.options?.[0]?.value ?? '']), ...Object.entries(extra)])
  assert.match((await by('uuid-generator').compute!(vals('uuid-generator'))).output, /[0-9a-f-]{36}/)
  assert.match((await by('roman-numeral-converter').compute!(vals('roman-numeral-converter', { input: '2026' }))).output, /MMXXVI/)
  assert.match((await by('ipv4-subnet-calculator').compute!(vals('ipv4-subnet-calculator', { ip: '192.168.1.10/24' }))).output, /192\.168\.1\.0/)
})
