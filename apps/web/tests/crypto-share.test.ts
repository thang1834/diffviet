// Node unit tests for the phase-3 client crypto. Run from apps/web:
//   npm run test:crypto
// (node --test with type stripping; crypto-share.ts uses erasable TS only.)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  base64UrlToBytes,
  bytesToBase64Url,
  decryptComment,
  decryptHistoryPayload,
  decryptSharePayload,
  encryptComment,
  encryptHistoryPayload,
  encryptSharePayload,
  generateShareKey,
  importShareKey,
} from '../app/utils/crypto-share.ts'

test('base64url round-trip incl. unicode-adjacent bytes', () => {
  const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255])
  assert.deepEqual(base64UrlToBytes(bytesToBase64Url(bytes)), bytes)
  assert.ok(!bytesToBase64Url(bytes).includes('='))
})

test('share payload encrypt/decrypt round-trip with fragment key', async () => {
  const { key, keyB64url } = await generateShareKey()
  assert.equal(base64UrlToBytes(keyB64url).length, 32)
  const payload = {
    left: 'Điều 1: bản gốc\nDòng hai',
    right: 'Điều 1: bản mới\nDòng hai\nDòng ba',
    leftName: 'goc.txt',
    rightName: 'moi.txt',
    formatKind: 'text',
    createdAt: '2026-12-17T00:00:00.000Z',
  }
  const blob = await encryptSharePayload(key, payload)
  // Blob is opaque: no plaintext leaks into what the server stores.
  assert.ok(!blob.includes('bản gốc'))
  const imported = await importShareKey(keyB64url)
  assert.deepEqual(await decryptSharePayload(imported, blob), payload)
})

test('wrong key and tampered blob fail to decrypt', async () => {
  const { key } = await generateShareKey()
  const other = await generateShareKey()
  const blob = await encryptSharePayload(key, { left: 'a', right: 'b', createdAt: 'x' })
  await assert.rejects(decryptSharePayload(other.key, blob))
  const tampered = blob.slice(0, -4) + (blob.endsWith('AAAA') ? 'BBBB' : 'AAAA')
  await assert.rejects(decryptSharePayload(key, tampered))
})

test('comment round-trip with the share key; AAD separates domains', async () => {
  const { key } = await generateShareKey()
  const blob = await encryptComment(key, 'Dòng này cần sửa dấu.')
  const comment = await decryptComment(key, blob)
  assert.equal(comment.body, 'Dòng này cần sửa dấu.')
  assert.ok(comment.createdAt)
  // A comment blob must not decrypt as a share payload (different AAD).
  await assert.rejects(decryptSharePayload(key, blob))
})

test('history payload round-trip; raw-JSON blob form also decodes', async () => {
  const { key } = await generateShareKey()
  const payload = { left: 'x', right: 'y', createdAt: '2026-12-17T00:00:00.000Z' }
  const blob = await encryptHistoryPayload(key, payload)
  assert.deepEqual(await decryptHistoryPayload(key, blob), payload)
  const rawJson = new TextDecoder().decode(base64UrlToBytes(blob))
  assert.deepEqual(await decryptHistoryPayload(key, rawJson), payload)
})

test('invalid key material is rejected', async () => {
  await assert.rejects(importShareKey(bytesToBase64Url(new Uint8Array(16))))
  await assert.rejects(importShareKey('!!!not-base64!!!'))
})
