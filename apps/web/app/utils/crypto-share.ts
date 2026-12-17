// Client-side encryption for DiffViet shares, comments and synced history
// (phase 3). AES-GCM 256 via WebCrypto. The share key travels only in the
// URL fragment (#k=...), which browsers never send to a server; the history
// key never leaves this device. The backend only ever stores opaque blobs.
//
// Blob format sent to the API (`encryptedBlob` / `encryptedBody`):
// base64url(JSON.stringify({ v: 1, iv, ciphertext })) where iv and
// ciphertext are standard base64. Decoding also accepts the raw JSON form.

export interface SharePayload {
  left: string
  right: string
  leftName?: string
  rightName?: string
  formatKind?: string
  createdAt: string
}

export interface CommentPayload {
  body: string
  createdAt: string
}

export interface EncryptedBlobJson {
  v: 1
  iv: string
  ciphertext: string
}

const HISTORY_KEY_STORAGE = 'diffviet-history-key-v1'

function subtle(): SubtleCrypto {
  const cryptoObj = globalThis.crypto
  if (!cryptoObj?.subtle) {
    throw new Error('WebCrypto is not available in this browser/context (a secure context is required).')
  }
  return cryptoObj.subtle
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/')
    + '='.repeat((4 - (value.length % 4)) % 4)
  return base64ToBytes(padded)
}

export async function generateShareKey(): Promise<{ key: CryptoKey, keyB64url: string }> {
  const key = await subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
  const raw = new Uint8Array(await subtle().exportKey('raw', key))
  return { key, keyB64url: bytesToBase64Url(raw) }
}

export async function importShareKey(keyB64url: string): Promise<CryptoKey> {
  const raw = base64UrlToBytes(keyB64url.trim())
  if (raw.length !== 32) throw new Error('Invalid share key length.')
  return subtle().importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt'])
}

async function encryptJson(key: CryptoKey, value: unknown, aad: string): Promise<string> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
  const plaintext = new TextEncoder().encode(JSON.stringify(value))
  const ciphertext = await subtle().encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: new TextEncoder().encode(aad) as BufferSource },
    key,
    plaintext as BufferSource,
  )
  const blob: EncryptedBlobJson = {
    v: 1,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  }
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(blob)))
}

function parseBlob(blob: string): EncryptedBlobJson {
  const trimmed = blob.trim()
  const json = trimmed.startsWith('{')
    ? trimmed
    : new TextDecoder().decode(base64UrlToBytes(trimmed))
  const parsed = JSON.parse(json) as Partial<EncryptedBlobJson>
  if (parsed.v !== 1 || typeof parsed.iv !== 'string' || typeof parsed.ciphertext !== 'string') {
    throw new Error('Unsupported encrypted blob format.')
  }
  return parsed as EncryptedBlobJson
}

async function decryptJson<T>(key: CryptoKey, blob: string, aad: string): Promise<T> {
  const parsed = parseBlob(blob)
  const plaintext = await subtle().decrypt(
    {
      name: 'AES-GCM',
      iv: base64ToBytes(parsed.iv) as BufferSource,
      additionalData: new TextEncoder().encode(aad) as BufferSource,
    },
    key,
    base64ToBytes(parsed.ciphertext) as BufferSource,
  )
  return JSON.parse(new TextDecoder().decode(plaintext)) as T
}

export function encryptSharePayload(key: CryptoKey, payload: SharePayload): Promise<string> {
  return encryptJson(key, payload, 'diffviet-share-v1')
}

export async function decryptSharePayload(key: CryptoKey, blob: string): Promise<SharePayload> {
  const payload = await decryptJson<SharePayload>(key, blob, 'diffviet-share-v1')
  if (typeof payload?.left !== 'string' || typeof payload?.right !== 'string') {
    throw new Error('Decrypted share payload is malformed.')
  }
  return payload
}

export function encryptComment(key: CryptoKey, body: string): Promise<string> {
  const payload: CommentPayload = { body, createdAt: new Date().toISOString() }
  return encryptJson(key, payload, 'diffviet-comment-v1')
}

export async function decryptComment(key: CryptoKey, blob: string): Promise<CommentPayload> {
  const payload = await decryptJson<CommentPayload>(key, blob, 'diffviet-comment-v1')
  if (typeof payload?.body !== 'string') throw new Error('Decrypted comment is malformed.')
  return payload
}

// --- Synced-history key ---------------------------------------------------
// Honest design: the history key is generated on this device and stored in
// localStorage. Blobs sync through the server, the key does not. Losing the
// key (clearing site data, another device without importing the key) means
// synced history cannot be read. Users can export/import the key manually.

export async function getOrCreateHistoryKey(): Promise<{ key: CryptoKey, keyB64url: string, created: boolean }> {
  const existing = globalThis.localStorage?.getItem(HISTORY_KEY_STORAGE)
  if (existing) {
    return { key: await importShareKey(existing), keyB64url: existing, created: false }
  }
  const generated = await generateShareKey()
  globalThis.localStorage?.setItem(HISTORY_KEY_STORAGE, generated.keyB64url)
  return { ...generated, created: true }
}

export function readHistoryKeyB64url(): string | null {
  return globalThis.localStorage?.getItem(HISTORY_KEY_STORAGE) ?? null
}

export async function importHistoryKey(keyB64url: string): Promise<void> {
  await importShareKey(keyB64url) // validates length/format before storing
  globalThis.localStorage?.setItem(HISTORY_KEY_STORAGE, keyB64url.trim())
}

export function encryptHistoryPayload(key: CryptoKey, payload: SharePayload): Promise<string> {
  return encryptJson(key, payload, 'diffviet-history-v1')
}

export async function decryptHistoryPayload(key: CryptoKey, blob: string): Promise<SharePayload> {
  const payload = await decryptJson<SharePayload>(key, blob, 'diffviet-history-v1')
  if (typeof payload?.left !== 'string' || typeof payload?.right !== 'string') {
    throw new Error('Decrypted history payload is malformed.')
  }
  return payload
}
