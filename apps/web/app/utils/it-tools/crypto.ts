// Công cụ mã hoá & bảo mật — tự triển khai sạch (clean-room) cho DiffViet.
// Chỉ học ý tưởng tính năng từ các bộ công cụ IT phổ biến, không sao chép mã nguồn.
// Mọi tính toán chạy phía trình duyệt (WebCrypto); bcrypt và danh sách từ BIP39
// được tải lười từ CDN khi người dùng thật sự bấm chạy.
import type { ItTool, ToolResult } from './types.ts'
import { base64ToBytes, bytesToBase64, bytesToHex, dec, enc, loadScript, randomBytes } from './types.ts'

const CATEGORY = 'Mã hoá & bảo mật'

// ---------------------------------------------------------------------------
// Tiện ích nội bộ
// ---------------------------------------------------------------------------

function isOn(v: string | undefined): boolean {
  return v === 'true' || v === '1' || v === 'on'
}

function parseIntInRange(raw: string | undefined, label: string, min: number, max: number, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback
  const n = Number(raw)
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${label} phải là số nguyên từ ${min} đến ${max}.`)
  }
  return n
}

function requireText(raw: string | undefined, label: string): string {
  const s = raw ?? ''
  if (s === '') throw new Error(`Vui lòng nhập ${label}.`)
  return s
}

/** Sao chép sang ArrayBuffer thuần để truyền cho WebCrypto ở mọi phiên bản TS. */
function toBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.length)
  copy.set(bytes)
  return copy.buffer
}

async function digestBytes(algorithm: string, data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest(algorithm, toBuffer(data)))
}

function bytesToBase64Chunked(bytes: Uint8Array): string {
  let out = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += bytesToBase64(bytes.subarray(i, i + CHUNK))
  }
  return out
}

function base64UrlEncode(bytes: Uint8Array): string {
  return bytesToBase64Chunked(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlDecode(text: string): Uint8Array {
  let s = text.trim().replace(/-/g, '+').replace(/_/g, '/')
  while (s.length % 4 !== 0) s += '='
  try {
    return base64ToBytes(s)
  }
  catch {
    throw new Error('Chuỗi Base64 không hợp lệ.')
  }
}

function decodeBase64Strict(text: string): Uint8Array {
  const cleaned = text.replace(/\s/g, '')
  if (cleaned === '') throw new Error('Vui lòng nhập chuỗi Base64.')
  if (!/^[A-Za-z0-9+/=_-]+$/.test(cleaned)) throw new Error('Chuỗi Base64 chứa ký tự không hợp lệ.')
  return base64UrlDecode(cleaned)
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} byte`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

// ---------------------------------------------------------------------------
// MD5 — tự viết theo đặc tả RFC 1321 (WebCrypto không hỗ trợ MD5).
// Chỉ dùng cho kiểm tra tính toàn vẹn / tương thích hệ cũ, không dùng bảo mật.
// ---------------------------------------------------------------------------

const MD5_SHIFT = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]

function md5Hex(input: Uint8Array): string {
  // Hằng số K[i] = floor(abs(sin(i+1)) * 2^32) theo RFC 1321.
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000))

  // Đệm: thêm bit 1, các bit 0, rồi độ dài gốc (bit) dạng 64-bit little-endian.
  const bitLenLow = (input.length << 3) >>> 0
  const bitLenHigh = Math.floor(input.length / 0x20000000) >>> 0
  const paddedLen = (((input.length + 8) >> 6) + 1) << 6
  const msg = new Uint8Array(paddedLen)
  msg.set(input)
  msg[input.length] = 0x80
  const view = new DataView(msg.buffer)
  view.setUint32(paddedLen - 8, bitLenLow, true)
  view.setUint32(paddedLen - 4, bitLenHigh, true)

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476

  const rotl = (x: number, c: number) => ((x << c) | (x >>> (32 - c))) >>> 0

  for (let block = 0; block < paddedLen; block += 64) {
    const M: number[] = []
    for (let i = 0; i < 16; i++) M.push(view.getUint32(block + i * 4, true))

    let A = a0
    let B = b0
    let C = c0
    let D = d0

    for (let i = 0; i < 64; i++) {
      let F: number
      let g: number
      if (i < 16) { F = (B & C) | (~B & D); g = i }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16 }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16 }
      else { F = C ^ (B | ~D); g = (7 * i) % 16 }

      F = (F + A + K[i]! + M[g]!) >>> 0
      A = D
      D = C
      C = B
      B = (B + rotl(F, MD5_SHIFT[i]!)) >>> 0
    }

    a0 = (a0 + A) >>> 0
    b0 = (b0 + B) >>> 0
    c0 = (c0 + C) >>> 0
    d0 = (d0 + D) >>> 0
  }

  const out = new Uint8Array(16)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, a0, true)
  outView.setUint32(4, b0, true)
  outView.setUint32(8, c0, true)
  outView.setUint32(12, d0, true)
  return bytesToHex(out)
}

// ---------------------------------------------------------------------------
// Base32 (RFC 4648) cho TOTP
// ---------------------------------------------------------------------------

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32Encode(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  return out
}

function base32Decode(text: string): Uint8Array {
  const cleaned = text.toUpperCase().replace(/[\s=-]/g, '')
  if (cleaned === '') throw new Error('Khoá bí mật (secret) đang trống.')
  const out: number[] = []
  let bits = 0
  let value = 0
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch)
    if (idx === -1) throw new Error(`Khoá bí mật chứa ký tự không thuộc Base32: "${ch}".`)
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  if (out.length === 0) throw new Error('Khoá bí mật quá ngắn.')
  return new Uint8Array(out)
}

// ---------------------------------------------------------------------------
// 1. Base64 <-> tệp
// ---------------------------------------------------------------------------

const base64FileConverter: ItTool = {
  slug: 'base64-file-converter',
  name: 'Chuyển đổi Base64 và tệp',
  desc: 'Mã hoá một tệp thành chuỗi Base64 (kèm data URI) hoặc giải mã chuỗi Base64 thành tệp để tải xuống.',
  category: CATEGORY,
  keywords: 'base64 file tep ma hoa giai ma data uri download',
  actionLabel: 'Chuyển đổi',
  fields: [
    {
      key: 'mode', label: 'Chế độ', type: 'select', default: 'encode',
      options: [
        { value: 'encode', label: 'Tệp → Base64' },
        { value: 'decode', label: 'Base64 → Tệp' },
      ],
    },
    { key: 'file', label: 'Chọn tệp (khi mã hoá)', type: 'file' },
    { key: 'base64', label: 'Chuỗi Base64 (khi giải mã)', type: 'textarea', placeholder: 'Dán chuỗi Base64 vào đây…' },
    { key: 'filename', label: 'Tên tệp khi tải xuống (khi giải mã)', type: 'text', default: 'tep-giai-ma.bin' },
  ],
  async compute(v, file) {
    if ((v.mode ?? 'encode') === 'encode') {
      if (!file) throw new Error('Vui lòng chọn một tệp để mã hoá.')
      const bytes = new Uint8Array(await file.arrayBuffer())
      const b64 = bytesToBase64Chunked(bytes)
      const mime = file.type || 'application/octet-stream'
      const preview = b64.length > 4000 ? `${b64.slice(0, 4000)}\n… (đã cắt ngắn khi hiển thị, tải tệp .txt để lấy đầy đủ)` : b64
      return {
        output: [
          `Tên tệp: ${file.name}`,
          `Kiểu MIME: ${mime}`,
          `Kích thước gốc: ${formatBytes(bytes.length)} → Base64: ${b64.length.toLocaleString('vi-VN')} ký tự`,
          '',
          'Base64:',
          preview,
          '',
          'Data URI:',
          `data:${mime};base64,${b64.length > 4000 ? `${b64.slice(0, 4000)}…` : b64}`,
        ].join('\n'),
        download: {
          name: `${file.name}.base64.txt`,
          href: `data:text/plain;charset=utf-8,${encodeURIComponent(b64)}`,
        },
      }
    }

    const bytes = decodeBase64Strict(requireText(v.base64, 'chuỗi Base64'))
    const name = (v.filename ?? '').trim() || 'tep-giai-ma.bin'
    const blob = new Blob([toBuffer(bytes)], { type: 'application/octet-stream' })
    return {
      output: `Đã giải mã thành công ${formatBytes(bytes.length)}. Bấm nút tải xuống để lưu tệp "${name}".`,
      download: { name, href: URL.createObjectURL(blob) },
    }
  },
}

// ---------------------------------------------------------------------------
// 2. Base64 <-> chuỗi (hỗ trợ Unicode)
// ---------------------------------------------------------------------------

const base64StringConverter: ItTool = {
  slug: 'base64-string-converter',
  name: 'Chuyển đổi Base64 và chuỗi',
  desc: 'Mã hoá chuỗi (kể cả tiếng Việt có dấu) thành Base64 hoặc giải mã ngược lại, có tuỳ chọn dạng an toàn cho URL.',
  category: CATEGORY,
  keywords: 'base64 string chuoi encode decode unicode url-safe',
  actionLabel: 'Chuyển đổi',
  fields: [
    {
      key: 'mode', label: 'Chế độ', type: 'select', default: 'encode',
      options: [
        { value: 'encode', label: 'Chuỗi → Base64' },
        { value: 'decode', label: 'Base64 → Chuỗi' },
      ],
    },
    { key: 'input', label: 'Nội dung', type: 'textarea', placeholder: 'Nhập chuỗi cần chuyển đổi…' },
    { key: 'urlSafe', label: 'Dạng an toàn cho URL (dùng - và _, bỏ dấu =)', type: 'checkbox', default: 'false' },
  ],
  compute(v) {
    const input = requireText(v.input, 'nội dung')
    if ((v.mode ?? 'encode') === 'encode') {
      const bytes = enc.encode(input)
      return { output: isOn(v.urlSafe) ? base64UrlEncode(bytes) : bytesToBase64Chunked(bytes) }
    }
    const bytes = decodeBase64Strict(input)
    try {
      return { output: dec.decode(bytes) }
    }
    catch {
      throw new Error('Dữ liệu giải mã không phải văn bản UTF-8 hợp lệ.')
    }
  },
}

// ---------------------------------------------------------------------------
// 3. Basic Auth
// ---------------------------------------------------------------------------

const basicAuthGenerator: ItTool = {
  slug: 'basic-auth-generator',
  name: 'Tạo tiêu đề Basic Auth',
  desc: 'Tạo tiêu đề Authorization: Basic từ tên đăng nhập và mật khẩu, hoặc giải mã một tiêu đề Basic có sẵn.',
  category: CATEGORY,
  keywords: 'basic auth authorization header dang nhap mat khau base64',
  actionLabel: 'Tạo tiêu đề',
  fields: [
    {
      key: 'mode', label: 'Chế độ', type: 'select', default: 'encode',
      options: [
        { value: 'encode', label: 'Tạo tiêu đề từ tài khoản' },
        { value: 'decode', label: 'Giải mã tiêu đề có sẵn' },
      ],
    },
    { key: 'username', label: 'Tên đăng nhập', type: 'text', placeholder: 'admin' },
    { key: 'password', label: 'Mật khẩu', type: 'password', placeholder: '••••••••' },
    { key: 'header', label: 'Tiêu đề cần giải mã', type: 'text', placeholder: 'Basic YWRtaW46cGFzc3dvcmQ=' },
  ],
  compute(v) {
    if ((v.mode ?? 'encode') === 'encode') {
      const username = requireText(v.username, 'tên đăng nhập')
      if (username.includes(':')) throw new Error('Tên đăng nhập không được chứa dấu hai chấm (:).')
      const password = v.password ?? ''
      const token = bytesToBase64Chunked(enc.encode(`${username}:${password}`))
      return {
        output: [
          `Authorization: Basic ${token}`,
          '',
          `Chuỗi gốc trước khi mã hoá: ${username}:${password}`,
          'Lưu ý: Basic Auth chỉ mã hoá Base64 chứ không mã hoá bảo mật — chỉ dùng qua HTTPS.',
        ].join('\n'),
      }
    }

    let raw = requireText(v.header, 'tiêu đề cần giải mã').trim()
    raw = raw.replace(/^authorization\s*:\s*/i, '').replace(/^basic\s+/i, '')
    const decoded = dec.decode(decodeBase64Strict(raw))
    const sep = decoded.indexOf(':')
    if (sep === -1) throw new Error('Tiêu đề giải mã không có dạng "tên đăng nhập:mật khẩu".')
    return {
      output: [
        `Tên đăng nhập: ${decoded.slice(0, sep)}`,
        `Mật khẩu: ${decoded.slice(sep + 1)}`,
      ].join('\n'),
    }
  },
}

// ---------------------------------------------------------------------------
// 4. bcrypt (tải lười bcryptjs từ CDN)
// ---------------------------------------------------------------------------

interface BcryptGlobal {
  genSaltSync: (rounds: number) => string
  hashSync: (text: string, salt: string) => string
  compareSync: (text: string, hash: string) => boolean
}

async function loadBcrypt(): Promise<BcryptGlobal> {
  await loadScript('https://cdn.jsdelivr.net/npm/bcryptjs@2.4.3/dist/bcrypt.min.js')
  const bcrypt = (globalThis as { dcodeIO?: { bcrypt?: BcryptGlobal } }).dcodeIO?.bcrypt
  if (!bcrypt) throw new Error('Không tải được thư viện bcrypt từ CDN.')
  return bcrypt
}

const bcryptTool: ItTool = {
  slug: 'bcrypt',
  name: 'Băm và kiểm tra bcrypt',
  desc: 'Băm mật khẩu bằng bcrypt với số vòng tuỳ chọn, hoặc kiểm tra một mật khẩu có khớp với chuỗi băm bcrypt hay không.',
  category: CATEGORY,
  keywords: 'bcrypt hash bam mat khau password salt kiem tra',
  actionLabel: 'Thực hiện',
  fields: [
    {
      key: 'mode', label: 'Chế độ', type: 'select', default: 'hash',
      options: [
        { value: 'hash', label: 'Băm mật khẩu' },
        { value: 'compare', label: 'Kiểm tra mật khẩu với chuỗi băm' },
      ],
    },
    { key: 'password', label: 'Mật khẩu', type: 'password', placeholder: 'Nhập mật khẩu…' },
    { key: 'rounds', label: 'Số vòng (cost, 4–15; càng cao càng chậm)', type: 'number', default: '10' },
    { key: 'hash', label: 'Chuỗi băm cần kiểm tra (khi kiểm tra)', type: 'textarea', placeholder: '$2a$10$…' },
  ],
  async compute(v) {
    const password = requireText(v.password, 'mật khẩu')
    const bcrypt = await loadBcrypt()

    if ((v.mode ?? 'hash') === 'hash') {
      const rounds = parseIntInRange(v.rounds, 'Số vòng', 4, 15, 10)
      const started = performance.now()
      const hash = bcrypt.hashSync(password, bcrypt.genSaltSync(rounds))
      const elapsed = Math.round(performance.now() - started)
      return {
        output: [
          hash,
          '',
          `Số vòng (cost): ${rounds} — thời gian băm: khoảng ${elapsed} ms trên máy này.`,
          'Mỗi lần băm sẽ cho chuỗi khác nhau do muối (salt) ngẫu nhiên, nhưng vẫn kiểm tra khớp được.',
        ].join('\n'),
      }
    }

    const hash = requireText(v.hash, 'chuỗi băm bcrypt').trim()
    if (!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash)) {
      throw new Error('Chuỗi băm không đúng định dạng bcrypt ($2a$/$2b$/$2y$…).')
    }
    const matched = bcrypt.compareSync(password, hash)
    return { output: matched ? 'Khớp: mật khẩu đúng với chuỗi băm này.' : 'Không khớp: mật khẩu không đúng với chuỗi băm này.' }
  },
}

// ---------------------------------------------------------------------------
// 5. BIP39 — cụm từ ghi nhớ (mnemonic)
// ---------------------------------------------------------------------------

let bip39WordlistCache: string[] | null = null

async function loadBip39Wordlist(): Promise<string[]> {
  if (bip39WordlistCache) return bip39WordlistCache
  const url = 'https://cdn.jsdelivr.net/npm/bip39@3.1.0/src/wordlists/english.json'
  let response: Response
  try {
    response = await fetch(url)
  }
  catch {
    throw new Error('Không tải được danh sách từ BIP39 từ CDN. Kiểm tra kết nối mạng rồi thử lại.')
  }
  if (!response.ok) throw new Error(`Không tải được danh sách từ BIP39 từ CDN (HTTP ${response.status}).`)
  const words = (await response.json()) as unknown
  if (!Array.isArray(words) || words.length !== 2048 || words.some(w => typeof w !== 'string')) {
    throw new Error('Danh sách từ BIP39 tải về không hợp lệ (cần đúng 2048 từ).')
  }
  bip39WordlistCache = words as string[]
  return bip39WordlistCache
}

function bytesToBitString(bytes: Uint8Array): string {
  return [...bytes].map(b => b.toString(2).padStart(8, '0')).join('')
}

const bip39Generator: ItTool = {
  slug: 'bip39-generator',
  name: 'Tạo cụm từ ghi nhớ BIP39',
  desc: 'Sinh cụm từ ghi nhớ (mnemonic) chuẩn BIP39 từ entropy ngẫu nhiên kèm bit kiểm tra SHA-256, hoặc kiểm tra một cụm từ có sẵn.',
  category: CATEGORY,
  keywords: 'bip39 mnemonic cum tu ghi nho seed phrase vi crypto entropy',
  actionLabel: 'Tạo cụm từ',
  fields: [
    {
      key: 'mode', label: 'Chế độ', type: 'select', default: 'generate',
      options: [
        { value: 'generate', label: 'Tạo cụm từ mới' },
        { value: 'validate', label: 'Kiểm tra cụm từ có sẵn' },
      ],
    },
    {
      key: 'wordCount', label: 'Số từ (khi tạo mới)', type: 'select', default: '12',
      options: [
        { value: '12', label: '12 từ (entropy 128 bit)' },
        { value: '15', label: '15 từ (entropy 160 bit)' },
        { value: '18', label: '18 từ (entropy 192 bit)' },
        { value: '21', label: '21 từ (entropy 224 bit)' },
        { value: '24', label: '24 từ (entropy 256 bit)' },
      ],
    },
    { key: 'mnemonic', label: 'Cụm từ cần kiểm tra (khi kiểm tra)', type: 'textarea', placeholder: 'abandon ability able about…' },
  ],
  async compute(v) {
    const wordlist = await loadBip39Wordlist()
    const indexOf = new Map(wordlist.map((w, i) => [w, i]))

    if ((v.mode ?? 'generate') === 'validate') {
      const words = requireText(v.mnemonic, 'cụm từ cần kiểm tra').trim().toLowerCase().split(/\s+/)
      if (![12, 15, 18, 21, 24].includes(words.length)) {
        throw new Error(`Cụm từ BIP39 phải có 12, 15, 18, 21 hoặc 24 từ (hiện có ${words.length} từ).`)
      }
      const unknown = words.filter(w => !indexOf.has(w))
      if (unknown.length > 0) throw new Error(`Từ không nằm trong danh sách BIP39 tiếng Anh: ${unknown.join(', ')}.`)
      const bits = words.map(w => indexOf.get(w)!.toString(2).padStart(11, '0')).join('')
      const checksumLen = bits.length / 33
      const entropyBits = bits.slice(0, bits.length - checksumLen)
      const entropy = new Uint8Array(entropyBits.length / 8)
      for (let i = 0; i < entropy.length; i++) entropy[i] = parseInt(entropyBits.slice(i * 8, i * 8 + 8), 2)
      const hashBits = bytesToBitString(await digestBytes('SHA-256', entropy))
      const valid = hashBits.slice(0, checksumLen) === bits.slice(bits.length - checksumLen)
      return {
        output: [
          valid ? 'Hợp lệ: cụm từ đúng chuẩn BIP39 (bit kiểm tra khớp).' : 'Không hợp lệ: bit kiểm tra không khớp — cụm từ có thể đã bị gõ sai.',
          `Số từ: ${words.length} — entropy: ${entropy.length * 8} bit`,
          `Entropy (hex): ${bytesToHex(entropy)}`,
        ].join('\n'),
      }
    }

    const wordCount = parseIntInRange(v.wordCount, 'Số từ', 12, 24, 12)
    if (![12, 15, 18, 21, 24].includes(wordCount)) throw new Error('Số từ phải là 12, 15, 18, 21 hoặc 24.')
    const entropyBitsLen = (wordCount * 32) / 3
    const entropy = randomBytes(entropyBitsLen / 8)
    const checksumLen = entropyBitsLen / 32
    const checksum = bytesToBitString(await digestBytes('SHA-256', entropy)).slice(0, checksumLen)
    const bits = bytesToBitString(entropy) + checksum
    const words: string[] = []
    for (let i = 0; i < bits.length; i += 11) {
      words.push(wordlist[parseInt(bits.slice(i, i + 11), 2)]!)
    }
    return {
      output: [
        words.join(' '),
        '',
        `Số từ: ${wordCount} — entropy: ${entropyBitsLen} bit — bit kiểm tra: ${checksumLen} bit`,
        `Entropy (hex): ${bytesToHex(entropy)}`,
        'Cảnh báo: ai có cụm từ này đều khôi phục được ví. Chỉ ghi ra giấy và cất nơi an toàn, không chụp màn hình hay gửi qua mạng.',
      ].join('\n'),
    }
  },
}

// ---------------------------------------------------------------------------
// 6. Mã hoá / giải mã văn bản (AES-GCM + PBKDF2)
// ---------------------------------------------------------------------------

const PBKDF2_ITERATIONS = 210_000

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey('raw', toBuffer(enc.encode(password)), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: toBuffer(salt), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

const encryptionTool: ItTool = {
  slug: 'encryption',
  name: 'Mã hoá và giải mã văn bản',
  desc: 'Mã hoá văn bản bằng AES-256-GCM với khoá dẫn xuất từ mật khẩu qua PBKDF2 (210.000 vòng), hoặc giải mã lại bằng đúng mật khẩu.',
  category: CATEGORY,
  keywords: 'encryption ma hoa giai ma aes gcm pbkdf2 mat khau van ban',
  actionLabel: 'Thực hiện',
  fields: [
    {
      key: 'mode', label: 'Chế độ', type: 'select', default: 'encrypt',
      options: [
        { value: 'encrypt', label: 'Mã hoá' },
        { value: 'decrypt', label: 'Giải mã' },
      ],
    },
    { key: 'input', label: 'Văn bản (hoặc chuỗi đã mã hoá khi giải mã)', type: 'textarea', placeholder: 'Nhập nội dung…' },
    { key: 'password', label: 'Mật khẩu', type: 'password', placeholder: 'Mật khẩu dùng để mã hoá / giải mã' },
  ],
  async compute(v) {
    const input = requireText(v.input, 'nội dung')
    const password = requireText(v.password, 'mật khẩu')

    if ((v.mode ?? 'encrypt') === 'encrypt') {
      const salt = randomBytes(16)
      const iv = randomBytes(12)
      const key = await deriveAesKey(password, salt)
      const cipher = new Uint8Array(await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: toBuffer(iv) },
        key,
        toBuffer(enc.encode(input)),
      ))
      const packed = new Uint8Array(salt.length + iv.length + cipher.length)
      packed.set(salt, 0)
      packed.set(iv, salt.length)
      packed.set(cipher, salt.length + iv.length)
      return {
        output: [
          bytesToBase64Chunked(packed),
          '',
          'Định dạng: Base64(muối 16 byte + IV 12 byte + bản mã AES-256-GCM).',
          'Hãy lưu mật khẩu riêng; mất mật khẩu là không giải mã được.',
        ].join('\n'),
      }
    }

    const packed = decodeBase64Strict(input)
    if (packed.length <= 16 + 12) throw new Error('Chuỗi mã hoá quá ngắn hoặc không đúng định dạng của công cụ này.')
    const salt = packed.subarray(0, 16)
    const iv = packed.subarray(16, 28)
    const cipher = packed.subarray(28)
    const key = await deriveAesKey(password, salt)
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBuffer(iv) }, key, toBuffer(cipher))
      return { output: dec.decode(new Uint8Array(plain)) }
    }
    catch {
      throw new Error('Giải mã thất bại: sai mật khẩu hoặc dữ liệu đã bị sửa đổi.')
    }
  },
}

// ---------------------------------------------------------------------------
// 7. Băm văn bản (SHA + MD5)
// ---------------------------------------------------------------------------

const hashText: ItTool = {
  slug: 'hash-text',
  name: 'Băm văn bản (hash)',
  desc: 'Tính giá trị băm MD5, SHA-1, SHA-256, SHA-384 và SHA-512 của một đoạn văn bản ngay trên trình duyệt.',
  category: CATEGORY,
  keywords: 'hash bam md5 sha1 sha256 sha384 sha512 checksum van ban',
  actionLabel: 'Tính băm',
  fields: [
    { key: 'input', label: 'Văn bản cần băm', type: 'textarea', placeholder: 'Nhập văn bản…' },
  ],
  async compute(v) {
    const input = requireText(v.input, 'văn bản cần băm')
    const bytes = enc.encode(input)
    const [sha1, sha256, sha384, sha512] = await Promise.all([
      digestBytes('SHA-1', bytes),
      digestBytes('SHA-256', bytes),
      digestBytes('SHA-384', bytes),
      digestBytes('SHA-512', bytes),
    ])
    return {
      output: [
        `MD5:     ${md5Hex(bytes)}`,
        `SHA-1:   ${bytesToHex(sha1)}`,
        `SHA-256: ${bytesToHex(sha256)}`,
        `SHA-384: ${bytesToHex(sha384)}`,
        `SHA-512: ${bytesToHex(sha512)}`,
        '',
        'Lưu ý: MD5 và SHA-1 đã yếu, chỉ dùng để đối chiếu dữ liệu cũ; hãy dùng SHA-256 trở lên cho mục đích bảo mật.',
      ].join('\n'),
    }
  },
}

// ---------------------------------------------------------------------------
// 8. HMAC
// ---------------------------------------------------------------------------

const hmacGenerator: ItTool = {
  slug: 'hmac-generator',
  name: 'Tạo chữ ký HMAC',
  desc: 'Tạo mã xác thực HMAC (SHA-1/256/384/512) cho một thông điệp bằng khoá bí mật, xuất dạng hex và Base64.',
  category: CATEGORY,
  keywords: 'hmac chu ky xac thuc sha256 secret key webhook',
  actionLabel: 'Tạo HMAC',
  fields: [
    { key: 'message', label: 'Thông điệp', type: 'textarea', placeholder: 'Nội dung cần ký…' },
    { key: 'secret', label: 'Khoá bí mật', type: 'password', placeholder: 'Khoá bí mật dùng để ký' },
    {
      key: 'algorithm', label: 'Thuật toán', type: 'select', default: 'SHA-256',
      options: [
        { value: 'SHA-1', label: 'HMAC-SHA-1' },
        { value: 'SHA-256', label: 'HMAC-SHA-256' },
        { value: 'SHA-384', label: 'HMAC-SHA-384' },
        { value: 'SHA-512', label: 'HMAC-SHA-512' },
      ],
    },
  ],
  async compute(v) {
    const message = requireText(v.message, 'thông điệp')
    const secret = requireText(v.secret, 'khoá bí mật')
    const algorithm = v.algorithm || 'SHA-256'
    if (!['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'].includes(algorithm)) {
      throw new Error('Thuật toán HMAC không được hỗ trợ.')
    }
    const key = await crypto.subtle.importKey(
      'raw',
      toBuffer(enc.encode(secret)),
      { name: 'HMAC', hash: algorithm },
      false,
      ['sign'],
    )
    const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, toBuffer(enc.encode(message))))
    return {
      output: [
        `HMAC-${algorithm.replace('SHA-', 'SHA')} (hex):    ${bytesToHex(signature)}`,
        `HMAC-${algorithm.replace('SHA-', 'SHA')} (Base64): ${bytesToBase64Chunked(signature)}`,
      ].join('\n'),
    }
  },
}

// ---------------------------------------------------------------------------
// 9. Giải mã JWT
// ---------------------------------------------------------------------------

function formatUnixTime(seconds: unknown): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null
  const date = new Date(seconds * 1000)
  if (Number.isNaN(date.getTime())) return null
  return `${date.toLocaleString('vi-VN')} (${seconds})`
}

const jwtParser: ItTool = {
  slug: 'jwt-parser',
  name: 'Giải mã JWT',
  desc: 'Đọc phần đầu (header) và nội dung (payload) của một JSON Web Token, kèm thời gian hết hạn — không kiểm tra chữ ký.',
  category: CATEGORY,
  keywords: 'jwt json web token decode giai ma header payload exp',
  actionLabel: 'Giải mã JWT',
  fields: [
    { key: 'token', label: 'Chuỗi JWT', type: 'textarea', placeholder: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.…' },
  ],
  compute(v) {
    const token = requireText(v.token, 'chuỗi JWT').trim()
    const parts = token.split('.')
    if (parts.length !== 3) throw new Error('JWT phải gồm đúng 3 phần ngăn cách bởi dấu chấm (header.payload.chữ ký).')

    const parsePart = (part: string, label: string): Record<string, unknown> => {
      let text: string
      try {
        text = dec.decode(base64UrlDecode(part))
      }
      catch {
        throw new Error(`Phần ${label} không phải Base64URL hợp lệ.`)
      }
      try {
        const parsed = JSON.parse(text) as unknown
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('not-object')
        return parsed as Record<string, unknown>
      }
      catch {
        throw new Error(`Phần ${label} không phải JSON hợp lệ.`)
      }
    }

    const header = parsePart(parts[0]!, 'header')
    const payload = parsePart(parts[1]!, 'payload')

    const lines = [
      'Header:',
      JSON.stringify(header, null, 2),
      '',
      'Payload:',
      JSON.stringify(payload, null, 2),
      '',
    ]

    const iat = formatUnixTime(payload.iat)
    const nbf = formatUnixTime(payload.nbf)
    const exp = formatUnixTime(payload.exp)
    if (iat) lines.push(`Phát hành lúc (iat): ${iat}`)
    if (nbf) lines.push(`Có hiệu lực từ (nbf): ${nbf}`)
    if (exp) {
      const expired = typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()
      lines.push(`Hết hạn lúc (exp): ${exp} — ${expired ? 'ĐÃ HẾT HẠN' : 'còn hạn'}`)
    }
    else {
      lines.push('Token không có thời gian hết hạn (exp).')
    }
    lines.push('', 'Lưu ý: công cụ chỉ đọc nội dung, không xác thực chữ ký. Đừng tin payload của token chưa được máy chủ kiểm chứng.')
    return { output: lines.join('\n') }
  },
}

// ---------------------------------------------------------------------------
// 10. OTP / TOTP
// ---------------------------------------------------------------------------

async function totpCode(secretBytes: Uint8Array, counter: number, digits: number, algorithm: string): Promise<string> {
  const counterBytes = new Uint8Array(8)
  new DataView(counterBytes.buffer).setBigUint64(0, BigInt(counter), false)
  const key = await crypto.subtle.importKey('raw', toBuffer(secretBytes), { name: 'HMAC', hash: algorithm }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, toBuffer(counterBytes)))
  const offset = mac[mac.length - 1]! & 0x0f
  const binary = ((mac[offset]! & 0x7f) << 24) | ((mac[offset + 1]! & 0xff) << 16) | ((mac[offset + 2]! & 0xff) << 8) | (mac[offset + 3]! & 0xff)
  return String(binary % 10 ** digits).padStart(digits, '0')
}

const otpTool: ItTool = {
  slug: 'otp-code-generator-and-validator',
  name: 'Tạo và kiểm tra mã OTP (TOTP)',
  desc: 'Tạo mã xác thực hai lớp TOTP từ khoá bí mật Base32 (để trống sẽ sinh khoá mới) và kiểm tra một mã có đúng hay không.',
  category: CATEGORY,
  keywords: 'otp totp 2fa ma xac thuc hai lop base32 google authenticator',
  actionLabel: 'Tạo mã OTP',
  fields: [
    { key: 'secret', label: 'Khoá bí mật Base32 (để trống để sinh mới)', type: 'text', placeholder: 'JBSWY3DPEHPK3PXP' },
    {
      key: 'digits', label: 'Số chữ số', type: 'select', default: '6',
      options: [
        { value: '6', label: '6 chữ số' },
        { value: '8', label: '8 chữ số' },
      ],
    },
    { key: 'period', label: 'Chu kỳ đổi mã (giây)', type: 'number', default: '30' },
    {
      key: 'algorithm', label: 'Thuật toán', type: 'select', default: 'SHA-1',
      options: [
        { value: 'SHA-1', label: 'SHA-1 (phổ biến nhất)' },
        { value: 'SHA-256', label: 'SHA-256' },
        { value: 'SHA-512', label: 'SHA-512' },
      ],
    },
    { key: 'code', label: 'Mã cần kiểm tra (tuỳ chọn)', type: 'text', placeholder: '123456' },
  ],
  async compute(v) {
    const digits = parseIntInRange(v.digits, 'Số chữ số', 6, 8, 6)
    if (digits !== 6 && digits !== 8) throw new Error('Số chữ số phải là 6 hoặc 8.')
    const period = parseIntInRange(v.period, 'Chu kỳ', 5, 300, 30)
    const algorithm = v.algorithm || 'SHA-1'
    if (!['SHA-1', 'SHA-256', 'SHA-512'].includes(algorithm)) throw new Error('Thuật toán OTP không được hỗ trợ.')

    const provided = (v.secret ?? '').trim()
    const secretBytes = provided === '' ? randomBytes(20) : base32Decode(provided)
    const secretBase32 = base32Encode(secretBytes)

    const nowSeconds = Math.floor(Date.now() / 1000)
    const counter = Math.floor(nowSeconds / period)
    const remaining = period - (nowSeconds % period)
    const [previous, current, next] = await Promise.all([
      totpCode(secretBytes, counter - 1, digits, algorithm),
      totpCode(secretBytes, counter, digits, algorithm),
      totpCode(secretBytes, counter + 1, digits, algorithm),
    ])

    const lines = [
      `Khoá bí mật (Base32): ${secretBase32}${provided === '' ? '  ← vừa sinh mới, hãy lưu lại' : ''}`,
      `Mã hiện tại: ${current} (còn hiệu lực khoảng ${remaining} giây)`,
      `Mã chu kỳ trước: ${previous} — mã chu kỳ sau: ${next}`,
      `URI otpauth: otpauth://totp/DiffViet?secret=${secretBase32}&digits=${digits}&period=${period}&algorithm=${algorithm.replace('-', '')}`,
    ]

    const codeToCheck = (v.code ?? '').trim()
    if (codeToCheck !== '') {
      if (!/^\d+$/.test(codeToCheck)) throw new Error('Mã cần kiểm tra chỉ được chứa chữ số.')
      const matched = codeToCheck === current
        ? 'khớp với chu kỳ hiện tại'
        : codeToCheck === previous
          ? 'khớp với chu kỳ trước (có thể do lệch giờ)'
          : codeToCheck === next
            ? 'khớp với chu kỳ sau (có thể do lệch giờ)'
            : null
      lines.push('', matched ? `Kiểm tra: mã ${codeToCheck} ${matched} — HỢP LỆ.` : `Kiểm tra: mã ${codeToCheck} không khớp — KHÔNG HỢP LỆ.`)
    }
    return { output: lines.join('\n') }
  },
}

// ---------------------------------------------------------------------------
// 11. Đánh giá độ mạnh mật khẩu
// ---------------------------------------------------------------------------

function humanizeSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds > 3.15e17) return 'hàng tỷ năm (thực tế không bẻ được bằng vét cạn)'
  if (seconds < 1) return 'dưới 1 giây'
  // [giới hạn trên (giây), số giây của một đơn vị, tên đơn vị]
  const units: [number, number, string][] = [
    [60, 1, 'giây'],
    [3600, 60, 'phút'],
    [86400, 3600, 'giờ'],
    [2592000, 86400, 'ngày'],
    [31536000, 2592000, 'tháng'],
    [3153600000, 31536000, 'năm'],
    [315360000000, 3153600000, 'thế kỷ'],
    [Number.POSITIVE_INFINITY, 315360000000, 'thiên niên kỷ'],
  ]
  const [, perUnit, label] = units.find(([limit]) => seconds < limit)!
  const value = seconds / perUnit
  const rounded = value >= 100 ? Math.round(value).toLocaleString('vi-VN') : value.toFixed(1).replace('.', ',')
  return `khoảng ${rounded} ${label}`
}

const passwordStrength: ItTool = {
  slug: 'password-strength-analyser',
  name: 'Đánh giá độ mạnh mật khẩu',
  desc: 'Ước lượng entropy, điểm độ mạnh và thời gian vét cạn của mật khẩu, kèm gợi ý cải thiện. Mật khẩu không rời khỏi trình duyệt.',
  category: CATEGORY,
  keywords: 'password strength do manh mat khau entropy danh gia bao mat',
  actionLabel: 'Đánh giá',
  fields: [
    { key: 'password', label: 'Mật khẩu cần đánh giá', type: 'password', placeholder: 'Nhập mật khẩu…' },
  ],
  compute(v) {
    const password = requireText(v.password, 'mật khẩu')
    const length = [...password].length

    const classes: [boolean, number, string][] = [
      [/[a-z]/.test(password), 26, 'chữ thường'],
      [/[A-Z]/.test(password), 26, 'chữ hoa'],
      [/\d/.test(password), 10, 'chữ số'],
      [/[^A-Za-z0-9\s]/.test(password), 33, 'ký tự đặc biệt'],
      [/\s/.test(password), 1, 'khoảng trắng'],
      [/[^\x00-\x7F]/.test(password), 100, 'ký tự Unicode (có dấu…)'],
    ]
    const used = classes.filter(([present]) => present)
    const poolSize = used.reduce((sum, [, size]) => sum + size, 0)
    let entropy = length * Math.log2(Math.max(poolSize, 2))

    // Phạt các mẫu dễ đoán.
    const penalties: string[] = []
    const lower = password.toLowerCase()
    const commonWords = ['password', 'matkhau', '123456', 'qwerty', 'admin', 'letmein', 'iloveyou', 'vietnam', 'hanoi', 'saigon', 'abc123', '111111', '000000']
    if (commonWords.some(w => lower.includes(w))) {
      entropy *= 0.35
      penalties.push('chứa từ/cụm quá phổ biến')
    }
    if (/(.)\1{2,}/.test(password)) {
      entropy -= 8
      penalties.push('có ký tự lặp lại nhiều lần')
    }
    if (/(?:012|123|234|345|456|567|678|789|abc|bcd|cde|def|qwe|wer|asd|sdf)/i.test(password)) {
      entropy -= 8
      penalties.push('có dãy ký tự liên tiếp trên bàn phím')
    }
    if (/^(19|20)\d{2}$/.test(password) || /^\d{6,8}$/.test(password)) {
      entropy = Math.min(entropy, 20)
      penalties.push('trông giống ngày tháng hoặc dãy số thuần')
    }
    entropy = Math.max(0, entropy)

    const score = entropy < 28 ? 0 : entropy < 36 ? 1 : entropy < 60 ? 2 : entropy < 80 ? 3 : 4
    const scoreLabel = ['Rất yếu', 'Yếu', 'Trung bình', 'Mạnh', 'Rất mạnh'][score]
    const guesses = 2 ** entropy
    // Giả định kẻ tấn công thử 10 tỷ lần/giây (GPU hiện đại, băm nhanh) và trung bình tìm thấy ở nửa không gian.
    const crackSeconds = guesses / 2 / 1e10

    const suggestions: string[] = []
    if (length < 12) suggestions.push('kéo dài lên ít nhất 12–16 ký tự (độ dài quan trọng hơn độ phức tạp)')
    if (!/[A-Z]/.test(password)) suggestions.push('thêm chữ hoa')
    if (!/[a-z]/.test(password)) suggestions.push('thêm chữ thường')
    if (!/\d/.test(password)) suggestions.push('thêm chữ số')
    if (!/[^A-Za-z0-9]/.test(password)) suggestions.push('thêm ký tự đặc biệt')
    if (penalties.length > 0) suggestions.push('tránh các mẫu dễ đoán đã nêu ở trên')
    suggestions.push('dùng mật khẩu riêng cho từng dịch vụ và bật xác thực hai lớp')

    return {
      output: [
        `Điểm độ mạnh: ${score}/4 — ${scoreLabel}`,
        `Độ dài: ${length} ký tự — nhóm ký tự: ${used.map(([, , name]) => name).join(', ') || 'không xác định'}`,
        `Entropy ước lượng: khoảng ${entropy.toFixed(1).replace('.', ',')} bit`,
        `Thời gian vét cạn ước lượng (10 tỷ lần thử/giây): ${humanizeSeconds(crackSeconds)}`,
        ...(penalties.length > 0 ? [`Điểm yếu phát hiện: ${penalties.join('; ')}.`] : []),
        '',
        'Gợi ý:',
        ...suggestions.map(s => `- ${s}`),
        '',
        'Lưu ý: đây là ước lượng tại chỗ; độ an toàn thật còn phụ thuộc cách dịch vụ lưu mật khẩu (bcrypt/argon2…) và việc mật khẩu có bị lộ ở nơi khác hay không.',
      ].join('\n'),
    }
  },
}

// ---------------------------------------------------------------------------
// 12. Cặp khoá RSA
// ---------------------------------------------------------------------------

function pemEncode(label: string, der: ArrayBuffer): string {
  const b64 = bytesToBase64Chunked(new Uint8Array(der))
  const lines = b64.match(/.{1,64}/g) ?? []
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----`
}

const rsaKeyPairGenerator: ItTool = {
  slug: 'rsa-key-pair-generator',
  name: 'Tạo cặp khoá RSA',
  desc: 'Sinh cặp khoá RSA (2048/3072/4096 bit) ngay trên trình duyệt và xuất dạng PEM: khoá công khai SPKI, khoá riêng PKCS#8.',
  category: CATEGORY,
  keywords: 'rsa key pair cap khoa public private pem spki pkcs8',
  actionLabel: 'Tạo cặp khoá',
  fields: [
    {
      key: 'bits', label: 'Độ dài khoá', type: 'select', default: '2048',
      options: [
        { value: '2048', label: '2048 bit (nhanh, đủ dùng phổ biến)' },
        { value: '3072', label: '3072 bit' },
        { value: '4096', label: '4096 bit (chậm hơn, bảo mật cao)' },
      ],
    },
    {
      key: 'usage', label: 'Mục đích sử dụng', type: 'select', default: 'sign',
      options: [
        { value: 'sign', label: 'Ký số (RSASSA-PKCS1-v1_5 + SHA-256)' },
        { value: 'encrypt', label: 'Mã hoá (RSA-OAEP + SHA-256)' },
      ],
    },
  ],
  async compute(v) {
    const bits = parseIntInRange(v.bits, 'Độ dài khoá', 2048, 4096, 2048)
    if (![2048, 3072, 4096].includes(bits)) throw new Error('Độ dài khoá phải là 2048, 3072 hoặc 4096 bit.')
    const usage = v.usage === 'encrypt' ? 'encrypt' : 'sign'
    const algorithm: RsaHashedKeyGenParams = {
      name: usage === 'sign' ? 'RSASSA-PKCS1-v1_5' : 'RSA-OAEP',
      modulusLength: bits,
      publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
      hash: 'SHA-256',
    }
    const keyPair = await crypto.subtle.generateKey(
      algorithm,
      true,
      usage === 'sign' ? ['sign', 'verify'] : ['encrypt', 'decrypt'],
    )
    const [publicDer, privateDer] = await Promise.all([
      crypto.subtle.exportKey('spki', keyPair.publicKey),
      crypto.subtle.exportKey('pkcs8', keyPair.privateKey),
    ])
    return {
      output: [
        `Thuật toán: ${algorithm.name} — ${bits} bit — số mũ công khai 65537`,
        '',
        'Khoá công khai (SPKI):',
        pemEncode('PUBLIC KEY', publicDer),
        '',
        'Khoá riêng (PKCS#8) — giữ bí mật tuyệt đối, không gửi qua mạng:',
        pemEncode('PRIVATE KEY', privateDer),
      ].join('\n'),
    }
  },
}

// ---------------------------------------------------------------------------
// 13. Làm rối chuỗi
// ---------------------------------------------------------------------------

const HOMOGLYPHS: Record<string, string> = {
  a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у',
  A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х',
}

const stringObfuscator: ItTool = {
  slug: 'string-obfuscator',
  name: 'Làm rối chuỗi',
  desc: 'Làm rối một chuỗi để hiển thị an toàn hơn: che phần giữa, thay bằng ký tự trông giống hệt, hoặc chuyển thành mã thoát Unicode.',
  category: CATEGORY,
  keywords: 'obfuscator lam roi chuoi che giau mask homoglyph unicode',
  actionLabel: 'Làm rối',
  fields: [
    { key: 'input', label: 'Chuỗi gốc', type: 'textarea', placeholder: 'Nhập chuỗi cần làm rối…' },
    {
      key: 'mode', label: 'Cách làm rối', type: 'select', default: 'mask',
      options: [
        { value: 'mask', label: 'Che phần giữa (giữ đầu/cuối)' },
        { value: 'homoglyph', label: 'Thay bằng ký tự trông giống hệt (Cyrillic)' },
        { value: 'unicode', label: 'Mã thoát Unicode (\\uXXXX)' },
        { value: 'leet', label: 'Thay chữ bằng số/ký tự (a→@, e→3…)' },
      ],
    },
    { key: 'keep', label: 'Số ký tự giữ lại mỗi đầu (khi che phần giữa)', type: 'number', default: '2' },
  ],
  compute(v): ToolResult {
    const input = requireText(v.input, 'chuỗi gốc')
    const mode = v.mode ?? 'mask'

    if (mode === 'mask') {
      const keep = parseIntInRange(v.keep, 'Số ký tự giữ lại', 0, 20, 2)
      const chars = [...input]
      if (chars.length <= keep * 2) {
        return { output: `${'*'.repeat(chars.length)}\n\nChuỗi quá ngắn so với số ký tự giữ lại nên đã che toàn bộ.` }
      }
      const masked = chars.slice(0, keep).join('') + '*'.repeat(chars.length - keep * 2) + chars.slice(chars.length - keep).join('')
      return { output: masked }
    }
    if (mode === 'homoglyph') {
      const out = [...input].map(ch => HOMOGLYPHS[ch] ?? ch).join('')
      return {
        output: `${out}\n\nLưu ý: một số ký tự Latin đã được thay bằng ký tự Cyrillic trông giống hệt — chuỗi nhìn như cũ nhưng khác mã Unicode, tìm kiếm/so khớp sẽ không khớp chuỗi gốc.`,
      }
    }
    if (mode === 'unicode') {
      const out = [...input].map((ch) => {
        const code = ch.codePointAt(0)!
        return code <= 0xffff
          ? `\\u${code.toString(16).padStart(4, '0')}`
          : `\\u{${code.toString(16)}}`
      }).join('')
      return { output: out }
    }
    if (mode === 'leet') {
      const map: Record<string, string> = { a: '@', A: '@', e: '3', E: '3', i: '1', I: '1', o: '0', O: '0', s: '$', S: '$', t: '7', T: '7', l: '1', L: '1', g: '9', G: '9', b: '8', B: '8' }
      return { output: [...input].map(ch => map[ch] ?? ch).join('') }
    }
    throw new Error('Cách làm rối không được hỗ trợ.')
  },
}

// ---------------------------------------------------------------------------
// 14. Token ngẫu nhiên
// ---------------------------------------------------------------------------

const tokenGenerator: ItTool = {
  slug: 'token-generator',
  name: 'Tạo token ngẫu nhiên',
  desc: 'Sinh chuỗi token ngẫu nhiên an toàn (crypto) với độ dài và bộ ký tự tuỳ chọn: chữ thường, chữ hoa, số, ký tự đặc biệt.',
  category: CATEGORY,
  keywords: 'token ngau nhien random string mat khau chuoi bao mat',
  actionLabel: 'Tạo token',
  fields: [
    { key: 'length', label: 'Độ dài mỗi token', type: 'number', default: '32' },
    { key: 'count', label: 'Số lượng token', type: 'number', default: '1' },
    { key: 'lowercase', label: 'Chữ thường (a–z)', type: 'checkbox', default: 'true' },
    { key: 'uppercase', label: 'Chữ hoa (A–Z)', type: 'checkbox', default: 'true' },
    { key: 'digits', label: 'Chữ số (0–9)', type: 'checkbox', default: 'true' },
    { key: 'symbols', label: 'Ký tự đặc biệt (!@#$…)', type: 'checkbox', default: 'false' },
  ],
  compute(v) {
    const length = parseIntInRange(v.length, 'Độ dài', 1, 512, 32)
    const count = parseIntInRange(v.count, 'Số lượng', 1, 100, 1)
    let charset = ''
    if (isOn(v.lowercase)) charset += 'abcdefghijklmnopqrstuvwxyz'
    if (isOn(v.uppercase)) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    if (isOn(v.digits)) charset += '0123456789'
    if (isOn(v.symbols)) charset += '!@#$%^&*()-_=+[]{}<>?'
    if (charset === '') throw new Error('Hãy chọn ít nhất một nhóm ký tự.')

    // Lấy mẫu loại bỏ (rejection sampling) để phân phối đều, không lệch modulo.
    const limit = Math.floor(256 / charset.length) * charset.length
    const makeToken = (): string => {
      let out = ''
      while (out.length < length) {
        for (const byte of randomBytes(length * 2)) {
          if (byte >= limit) continue
          out += charset[byte % charset.length]
          if (out.length === length) break
        }
      }
      return out
    }
    const tokens = Array.from({ length: count }, makeToken)
    const entropy = length * Math.log2(charset.length)
    return {
      output: [
        ...tokens,
        '',
        `Bộ ký tự: ${charset.length} ký tự — entropy mỗi token: khoảng ${entropy.toFixed(0)} bit.`,
      ].join('\n'),
    }
  },
}

// ---------------------------------------------------------------------------
// 15. ULID
// ---------------------------------------------------------------------------

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

function encodeUlidTime(time: number): string {
  let out = ''
  let remaining = time
  for (let i = 0; i < 10; i++) {
    out = CROCKFORD[remaining % 32] + out
    remaining = Math.floor(remaining / 32)
  }
  return out
}

function encodeUlidRandom(bytes: Uint8Array): string {
  // 80 bit ngẫu nhiên -> 16 ký tự Crockford Base32.
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = value * 256 + byte
    bits += 8
    while (bits >= 5) {
      const shift = bits - 5
      const idx = Math.floor(value / 2 ** shift) % 32
      out += CROCKFORD[idx]
      value -= idx * 2 ** shift
      bits -= 5
    }
  }
  return out
}

const ulidGenerator: ItTool = {
  slug: 'ulid-generator',
  name: 'Tạo ULID',
  desc: 'Sinh mã ULID 26 ký tự (48 bit thời gian + 80 bit ngẫu nhiên) sắp xếp được theo thứ tự thời gian, hoặc giải mã một ULID có sẵn.',
  category: CATEGORY,
  keywords: 'ulid id dinh danh sap xep thoi gian crockford base32',
  actionLabel: 'Tạo ULID',
  fields: [
    {
      key: 'mode', label: 'Chế độ', type: 'select', default: 'generate',
      options: [
        { value: 'generate', label: 'Tạo ULID mới' },
        { value: 'decode', label: 'Giải mã ULID có sẵn' },
      ],
    },
    { key: 'count', label: 'Số lượng (khi tạo mới)', type: 'number', default: '1' },
    { key: 'ulid', label: 'ULID cần giải mã (khi giải mã)', type: 'text', placeholder: '01ARZ3NDEKTSV4RRFFQ69G5FAV' },
  ],
  compute(v) {
    if ((v.mode ?? 'generate') === 'decode') {
      const raw = requireText(v.ulid, 'ULID cần giải mã').trim().toUpperCase()
      if (raw.length !== 26) throw new Error(`ULID phải dài đúng 26 ký tự (hiện có ${raw.length}).`)
      if ([...raw].some(ch => !CROCKFORD.includes(ch))) {
        throw new Error('ULID chứa ký tự không thuộc bảng Crockford Base32 (không có I, L, O, U).')
      }
      let time = 0
      for (const ch of raw.slice(0, 10)) time = time * 32 + CROCKFORD.indexOf(ch)
      const date = new Date(time)
      if (Number.isNaN(date.getTime())) throw new Error('Phần thời gian của ULID không hợp lệ.')
      return {
        output: [
          `ULID: ${raw}`,
          `Thời gian tạo: ${date.toLocaleString('vi-VN')} (${time} ms từ mốc Unix)`,
          `Phần ngẫu nhiên: ${raw.slice(10)}`,
        ].join('\n'),
      }
    }

    const count = parseIntInRange(v.count, 'Số lượng', 1, 100, 1)
    const now = Date.now()
    const ulids = Array.from({ length: count }, () => encodeUlidTime(now) + encodeUlidRandom(randomBytes(10)))
    return {
      output: [
        ...ulids,
        '',
        `Thời gian mã hoá trong ULID: ${new Date(now).toLocaleString('vi-VN')}. ULID sắp xếp theo thứ tự chữ cái cũng là thứ tự thời gian.`,
      ].join('\n'),
    }
  },
}

// ---------------------------------------------------------------------------
// 16. UUID
// ---------------------------------------------------------------------------

function uuidV4(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = randomBytes(16)
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = bytesToHex(bytes)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const uuidGenerator: ItTool = {
  slug: 'uuid-generator',
  name: 'Tạo UUID',
  desc: 'Sinh UUID phiên bản 4 ngẫu nhiên, hoặc lấy UUID rỗng (nil) và UUID cực đại (max) theo RFC 9562.',
  category: CATEGORY,
  keywords: 'uuid guid v4 nil max dinh danh ngau nhien',
  actionLabel: 'Tạo UUID',
  fields: [
    {
      key: 'kind', label: 'Loại UUID', type: 'select', default: 'v4',
      options: [
        { value: 'v4', label: 'UUID v4 (ngẫu nhiên)' },
        { value: 'nil', label: 'UUID rỗng (nil — toàn số 0)' },
        { value: 'max', label: 'UUID cực đại (max — toàn chữ f)' },
      ],
    },
    { key: 'count', label: 'Số lượng (chỉ áp dụng cho v4)', type: 'number', default: '1' },
    { key: 'uppercase', label: 'Viết hoa', type: 'checkbox', default: 'false' },
    { key: 'braces', label: 'Bao trong dấu ngoặc nhọn {…}', type: 'checkbox', default: 'false' },
  ],
  compute(v) {
    const kind = v.kind ?? 'v4'
    let uuids: string[]
    if (kind === 'nil') uuids = ['00000000-0000-0000-0000-000000000000']
    else if (kind === 'max') uuids = ['ffffffff-ffff-ffff-ffff-ffffffffffff']
    else if (kind === 'v4') {
      const count = parseIntInRange(v.count, 'Số lượng', 1, 100, 1)
      uuids = Array.from({ length: count }, uuidV4)
    }
    else throw new Error('Loại UUID không được hỗ trợ.')

    const formatted = uuids.map((u) => {
      let out = isOn(v.uppercase) ? u.toUpperCase() : u
      if (isOn(v.braces)) out = `{${out}}`
      return out
    })
    return { output: formatted.join('\n') }
  },
}

// ---------------------------------------------------------------------------
// Danh sách xuất ra
// ---------------------------------------------------------------------------

export const cryptoTools: ItTool[] = [
  base64FileConverter,
  base64StringConverter,
  basicAuthGenerator,
  bcryptTool,
  bip39Generator,
  encryptionTool,
  hashText,
  hmacGenerator,
  jwtParser,
  otpTool,
  passwordStrength,
  rsaKeyPairGenerator,
  stringObfuscator,
  tokenGenerator,
  ulidGenerator,
  uuidGenerator,
]
