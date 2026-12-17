// Folder / ZIP tree diff with content hashes (feature #37).
import { readZip } from './zip.ts'

export interface FileEntryInfo {
  path: string
  size: number
  hash: string
}

export interface ArchiveChange {
  path: string
  type: 'added' | 'removed' | 'changed' | 'unchanged'
  leftSize?: number
  rightSize?: number
  leftHash?: string
  rightHash?: string
}

export interface ArchiveDiffResult {
  changes: ArchiveChange[]
  stats: { added: number, removed: number, changed: number, unchanged: number }
}

export async function hashBytes(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export async function entriesFromZip(bytes: Uint8Array): Promise<FileEntryInfo[]> {
  const entries = readZip(bytes)
  const out: FileEntryInfo[] = []
  for (const entry of entries) {
    out.push({ path: entry.path, size: entry.size, hash: await hashBytes(await entry.data()) })
  }
  return out.sort((a, b) => a.path.localeCompare(b.path))
}

export async function entriesFromFiles(
  files: { path: string, bytes: Uint8Array }[],
): Promise<FileEntryInfo[]> {
  const out: FileEntryInfo[] = []
  for (const file of files) {
    out.push({ path: file.path.replace(/\\/g, '/'), size: file.bytes.length, hash: await hashBytes(file.bytes) })
  }
  return out.sort((a, b) => a.path.localeCompare(b.path))
}

export function diffEntries(left: FileEntryInfo[], right: FileEntryInfo[]): ArchiveDiffResult {
  const rightByPath = new Map(right.map(entry => [entry.path, entry]))
  const changes: ArchiveChange[] = []
  for (const entry of left) {
    const counterpart = rightByPath.get(entry.path)
    if (!counterpart) {
      changes.push({ path: entry.path, type: 'removed', leftSize: entry.size, leftHash: entry.hash })
    } else if (counterpart.hash !== entry.hash) {
      changes.push({
        path: entry.path, type: 'changed',
        leftSize: entry.size, rightSize: counterpart.size,
        leftHash: entry.hash, rightHash: counterpart.hash,
      })
    } else {
      changes.push({ path: entry.path, type: 'unchanged', leftSize: entry.size, rightSize: counterpart.size })
    }
  }
  for (const entry of right) {
    if (!left.some(e => e.path === entry.path)) {
      changes.push({ path: entry.path, type: 'added', rightSize: entry.size, rightHash: entry.hash })
    }
  }
  changes.sort((a, b) => a.path.localeCompare(b.path))
  return {
    changes,
    stats: {
      added: changes.filter(c => c.type === 'added').length,
      removed: changes.filter(c => c.type === 'removed').length,
      changed: changes.filter(c => c.type === 'changed').length,
      unchanged: changes.filter(c => c.type === 'unchanged').length,
    },
  }
}
