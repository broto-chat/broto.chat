import type { SpeechSide } from '@broto/tipos'

export interface TrechoGuardado {
  id: string
  ws: string
  reuniaoId: string
  quem: SpeechSide
  inicio: number
  fim: number
  wav: Uint8Array<ArrayBuffer>
  em: number
}

const BANCO = 'broto-reunioes'
const LOJA = 'trechos'

let aberto: Promise<IDBDatabase | null> | null = null
function abre(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  aberto ??= new Promise((ok) => {
    try {
      const r = indexedDB.open(BANCO, 1)
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(LOJA)) r.result.createObjectStore(LOJA, { keyPath: 'id' })
      }
      r.onsuccess = () => ok(r.result)
      r.onerror = () => ok(null)
    } catch {
      ok(null)
    }
  })
  return aberto
}

function faz<T>(modo: IDBTransactionMode, f: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return abre().then(
    (db) =>
      new Promise((ok) => {
        if (!db) return ok(null)
        try {
          const r = f(db.transaction(LOJA, modo).objectStore(LOJA))
          r.onsuccess = () => ok(r.result)
          r.onerror = () => ok(null)
        } catch {
          ok(null)
        }
      }),
  )
}

export const guardaTrecho = (t: TrechoGuardado) => faz('readwrite', (l) => l.put(t))
export const esqueceTrecho = (id: string) => faz('readwrite', (l) => l.delete(id))
export const trechosGuardados = async (): Promise<TrechoGuardado[]> =>
  ((await faz('readonly', (l) => l.getAll())) as TrechoGuardado[] | null) ?? []
