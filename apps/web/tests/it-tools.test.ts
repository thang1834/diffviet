import assert from 'node:assert/strict'
import { test } from 'node:test'
import { IT_TOOLS } from '../app/utils/it-tools/index.ts'

test('it-tools: catalog has 87 unique tools with compute or link', () => {
  assert.equal(IT_TOOLS.length, 87)
  assert.equal(new Set(IT_TOOLS.map(t => t.slug)).size, 87)
  for (const t of IT_TOOLS) assert.ok(t.compute || t.link, t.slug)
})

// Dữ liệu mẫu cho các trường không có mặc định; còn lại dùng mặc định của trường.
const SAMPLES = {
  'integer-base-converter': { input: '255' },
  'color-converter': { input: '#3b82f6' },
  'date-time-converter': { input: '2026-12-19T08:00:00' },
  'roman-numeral-converter': { input: '2026' },
  'sql-prettify': { input: 'select id,name from users where id=1' },
  'xml-formatter': { input: '<root><a>1</a></root>' },
  'json-to-csv': { input: '[{"a":1,"b":"x"},{"a":2,"b":"y"}]' },
  'json-to-toml': { input: '{"a":1,"b":{"c":"x"}}' },
  'json-to-xml': { input: '{"a":1}' },
  'json-to-yaml-converter': { input: '{"a":1,"b":[1,2]}' },
  'json-minify': { input: '{ "a": 1 }' },
  'toml-to-json': { input: 'a = 1\n[b]\nc = "x"' },
  'toml-to-yaml': { input: 'a = 1' },
  'json-viewer': { input: '{"a":[1,2]}' },
  'yaml-viewer': { input: 'a: 1\nb:\n  - x' },
  'xml-to-json': { input: '<root><a>1</a></root>' },
  'yaml-to-json-converter': { input: 'a: 1' },
  'yaml-to-toml': { input: 'a: 1' },
  'bcrypt': { password: 'mat-khau-mau', rounds: '4' },
  'hash-text': { input: 'DiffViet' },
  'base64-string-converter': { input: 'Xin chào' },
  'base64-file-converter': { base64: 'aGVsbG8=' },
  'password-strength-analyser': { password: 'MatKhauManh!2026' },
  'jwt-parser': { token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c' },
  'string-obfuscator': { input: 'so-dien-thoai-0912345678' },
  'encryption': { input: 'nội dung bí mật', password: 'mat-khau' },
  'hmac-generator': { message: 'hello', secret: 'khoa-bi-mat' },
  'basic-auth-generator': { username: 'walter', password: 'mat-khau' },
  'otp-code-generator-and-validator': { secret: 'JBSWY3DPEHPK3PXP' },
  'safelink-decoder': { url: 'https://example.com/?url=https%3A%2F%2Fdiffviet.example%2F' },
  'user-agent-parser': { ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36' },
  'benchmark-builder': { snippet: 'let s=0; for(let i=0;i<100;i++) s+=i;', iterations: '10' },
  'chronometer': { start: '08:00:00', end: '09:30:15', laps: '08:10:00\n08:40:00' },
  'text-to-nato-alphabet': { input: 'SOS 123' },
  'email-normalizer': { input: 'Walter.Test+tag@Gmail.com' },
  'list-converter': { input: 'một\nhai\nmột' },
  'case-converter': { input: 'xin chào thế giới' },
  'html-entities': { input: '<p>Xin chào & bạn</p>' },
  'markdown-to-html': { input: '# Tiêu đề\n\nĐoạn **đậm**.' },
  'numeronym-generator': { input: 'internationalization localization' },
  'slugify-string': { input: 'Xin chào thế giới!' },
  'text-to-binary': { input: 'Hi' },
  'text-to-unicode': { input: 'Xin chào' },
  'wifi-qr-code-generator': { password: 'mat-khau-wifi' },
}

const fileFor = (slug: string) => slug === 'pdf-signature-checker'
  ? new File(['%PDF-1.7\n1 0 obj<</Type/Sig/ByteRange[0 100 200 300]/Name(Walter)>>endobj\n%%EOF'], 'mau.pdf', { type: 'application/pdf' })
  : new File(['hello diffviet'], 'mau.txt', { type: 'text/plain' })

test('it-tools: smoke test mọi compute với dữ liệu mẫu', async () => {
  const tools = IT_TOOLS.filter(t => t.compute)
  assert.equal(tools.length, 85)
  for (const tool of tools) {
    const values: Record<string, string> = Object.fromEntries(
      tool.fields.map(f => [f.key, f.default ?? f.options?.[0]?.value ?? (f.type === 'checkbox' ? 'false' : '')]),
    )
    Object.assign(values, SAMPLES[tool.slug] ?? {})
    const result = await tool.compute!(values, fileFor(tool.slug))
    const output = (result.output ?? '').trim()
    if (tool.slug === 'device-information') {
      // Chỉ đọc được trong trình duyệt thật; ngoài trình duyệt phải báo rõ.
      assert.match(output, /cần chạy trong trình duyệt/, tool.slug)
      continue
    }
    assert.ok(output || result.image || result.html, `${tool.slug}: kết quả rỗng`)
    assert.doesNotMatch(output, /^Lỗi:/, `${tool.slug}: ${output.slice(0, 120)}`)
  }
})

test('it-tools: sample computes work', async () => {
  const by = (slug: string) => IT_TOOLS.find(t => t.slug === slug)!
  const vals = (slug: string, extra: Record<string, string> = {}) => Object.fromEntries([...by(slug).fields.map(f => [f.key, f.default ?? f.options?.[0]?.value ?? '']), ...Object.entries(extra)])
  assert.match((await by('uuid-generator').compute!(vals('uuid-generator'))).output, /[0-9a-f-]{36}/)
  assert.match((await by('roman-numeral-converter').compute!(vals('roman-numeral-converter', { input: '2026' }))).output, /MMXXVI/)
  assert.match((await by('ipv4-subnet-calculator').compute!(vals('ipv4-subnet-calculator', { ip: '192.168.1.10/24' }))).output, /192\.168\.1\.0/)
  const typing = await by('typing-svg-generator').compute!(vals('typing-svg-generator'))
  assert.match(typing.output, /!\[Typing SVG\]\(typing\.svg\)/)
  assert.match(typing.image!, /^data:image\/svg\+xml/)
  assert.equal(typing.download?.name, 'typing.svg')
})
