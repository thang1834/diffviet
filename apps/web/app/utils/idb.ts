// Tiny IndexedDB wrapper for local diff history (feature #24).
// History never leaves the device; users can delete single entries or all.
export interface HistoryEntry {
  id: string
  createdAt: number
  title: string
  left: string
  right: string
  leftName: string
  rightName: string
}

const DB_NAME = 'diffviet'
const STORE = 'history'
const MAX_ENTRIES = 50
const MAX_ENTRY_CHARS = 200_000

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(db => new Promise<T>((resolve, reject) => {
    const request = run(db.transaction(STORE, mode).objectStore(STORE))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }))
}

export async function listHistory(): Promise<HistoryEntry[]> {
  const entries = await tx<HistoryEntry[]>('readonly', store => store.getAll() as IDBRequest<HistoryEntry[]>)
  return entries.sort((a, b) => b.createdAt - a.createdAt)
}

export function historyContentHash(left: string, right: string): string {
  return `${left.length}:${right.length}:${left.slice(0, 64)}:${right.slice(0, 64)}`
}

/** True when the newest entry already holds exactly this content. */
export function isDuplicateOfLatest(
  entries: Pick<HistoryEntry, 'left' | 'right'>[],
  entry: Pick<HistoryEntry, 'left' | 'right'>,
): boolean {
  const latest = entries[0]
  return !!latest && latest.left === entry.left && latest.right === entry.right
}

export async function addHistory(entry: Omit<HistoryEntry, 'id' | 'createdAt'>): Promise<void> {
  if (entry.left.length + entry.right.length > MAX_ENTRY_CHARS) return
  // Restoring/viewing an entry must not create a duplicate version.
  if (isDuplicateOfLatest(await listHistory(), entry)) return
  const full: HistoryEntry = { ...entry, id: crypto.randomUUID(), createdAt: Date.now() }
  await tx('readwrite', store => store.put(full))
  const entries = await listHistory()
  for (const stale of entries.slice(MAX_ENTRIES)) {
    await tx('readwrite', store => store.delete(stale.id))
  }
}

export async function deleteHistory(id: string): Promise<void> {
  await tx('readwrite', store => store.delete(id))
}

export async function clearHistory(): Promise<void> {
  await tx('readwrite', store => store.clear())
}
