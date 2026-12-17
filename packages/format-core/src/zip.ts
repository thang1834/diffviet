// Minimal read-only ZIP reader (stored + deflate) with zip-bomb caps.
// Office Open XML, ODS and plain .zip all share this container; writing
// our own reader keeps the bundle dependency-free and auditable.
export interface ZipEntry {
  path: string
  size: number
  compressedSize: number
  method: number
  data: () => Promise<Uint8Array>
}

export interface ZipLimits {
  maxEntries?: number
  maxTotalUncompressed?: number
  maxRatio?: number
}

const DEFAULT_LIMITS: Required<ZipLimits> = {
  maxEntries: 10_000,
  maxTotalUncompressed: 200 * 1024 * 1024,
  maxRatio: 200,
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Trình duyệt không hỗ trợ giải nén deflate.')
  }
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export function isZip(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b
    && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)
}

export function readZip(bytes: Uint8Array, limits: ZipLimits = {}): ZipEntry[] {
  const cap = { ...DEFAULT_LIMITS, ...limits }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // Find End Of Central Directory by scanning the tail (comment <= 64 KiB).
  let eocd = -1
  const minPos = Math.max(0, bytes.length - 22 - 65536)
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('Không đọc được cấu trúc ZIP (thiếu end-of-central-directory).')
  const count = view.getUint16(eocd + 10, true)
  if (count > cap.maxEntries) throw new Error(`ZIP có ${count} mục, vượt trần ${cap.maxEntries}.`)
  let offset = view.getUint32(eocd + 16, true)
  const entries: ZipEntry[] = []
  let total = 0
  const decoder = new TextDecoder('utf-8')
  for (let n = 0; n < count; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error('Cấu trúc ZIP hỏng ở central directory.')
    const method = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const size = view.getUint32(offset + 24, true)
    const nameLen = view.getUint16(offset + 28, true)
    const extraLen = view.getUint16(offset + 30, true)
    const commentLen = view.getUint16(offset + 32, true)
    const localOffset = view.getUint32(offset + 42, true)
    const path = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen))
    total += size
    if (total > cap.maxTotalUncompressed) throw new Error('Tổng kích thước giải nén vượt trần an toàn (zip bomb).')
    if (compressedSize > 0 && size / compressedSize > cap.maxRatio && size > 1024 * 1024) {
      throw new Error('Tỉ lệ nén bất thường, từ chối giải nén (zip bomb).')
    }
    if (!path.endsWith('/')) {
      entries.push({
        path,
        size,
        compressedSize,
        method,
        data: async () => {
          if (view.getUint32(localOffset, true) !== 0x04034b50) throw new Error(`Mục ZIP hỏng: ${path}`)
          const localNameLen = view.getUint16(localOffset + 26, true)
          const localExtraLen = view.getUint16(localOffset + 28, true)
          const start = localOffset + 30 + localNameLen + localExtraLen
          const raw = bytes.subarray(start, start + compressedSize)
          if (method === 0) return new Uint8Array(raw)
          if (method === 8) return inflateRaw(raw)
          throw new Error(`Phương pháp nén ZIP ${method} chưa hỗ trợ (${path}).`)
        },
      })
    }
    offset += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

export async function readZipText(entry: ZipEntry): Promise<string> {
  return new TextDecoder('utf-8').decode(await entry.data())
}

export function zipEntryMap(entries: ZipEntry[]): Map<string, ZipEntry> {
  return new Map(entries.map(entry => [entry.path, entry]))
}
