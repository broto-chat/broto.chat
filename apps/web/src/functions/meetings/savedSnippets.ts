import type { SpeechSide } from '@broto/types'

export interface SavedSnippet {
  id: string
  ws: string
  reuniaoId: string
  quem: SpeechSide
  inicio: number
  fim: number
  wav: Uint8Array<ArrayBuffer>
  em: number
}

const DATABASE = 'broto-reunioes'
const STORE = 'trechos'

let aberto: Promise<IDBDatabase | null> | null = null
function doOpen(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  aberto ??= new Promise((ok) => {
    try {
      const r = indexedDB.open(DATABASE, 1)
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id' })
      }
      r.onsuccess = () => ok(r.result)
      r.onerror = () => ok(null)
    } catch {
      ok(null)
    }
  })
  return aberto
}

function does<T>(mode: IDBTransactionMode, f: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return doOpen().then(
    (db) =>
      new Promise((ok) => {
        if (!db) return ok(null)
        try {
          const r = f(db.transaction(STORE, mode).objectStore(STORE))
          r.onsuccess = () => ok(r.result)
          r.onerror = () => ok(null)
        } catch {
          ok(null)
        }
      }),
  )
}

export const saveSnippet = (t: SavedSnippet) => does('readwrite', (l) => l.put(t))
export const forgetSnippet = (id: string) => does('readwrite', (l) => l.delete(id))
export const savedSnippets = async (): Promise<SavedSnippet[]> =>
  ((await does('readonly', (l) => l.getAll())) as SavedSnippet[] | null) ?? []
