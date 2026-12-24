import { existsSync, lstatSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

export const copyFolder = (dataDir: string) => join(dataDir, 'copias')

export function copyName(now = Date.now()): string {
  const d = new Date(now).toISOString()
  return `broto-${d.slice(0, 10)}_${d.slice(11, 19).replaceAll(':', '-')}.db`
}

const COPY_NAME = /^broto-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.db$/

export interface ServerCopy {
  nome: string
  bytes: number
  em: number
}

export function copyList(folder: string): ServerCopy[] {
  if (!existsSync(folder)) return []
  return readdirSync(folder)
    .filter((n) => COPY_NAME.test(n))
    .map((name) => {
      const s = statSync(join(folder, name))
      return { nome: name, bytes: s.size, em: s.mtimeMs }
    })
    .sort((a, b) => b.em - a.em)
}

export function deleteOldCopies(folder: string, keep: number): { apagadas: number; bytes: number } {
  const old = copyList(folder).slice(Math.max(1, keep))
  for (const c of old) rmSync(join(folder, c.nome), { force: true })
  return { apagadas: old.length, bytes: old.reduce((n, c) => n + c.bytes, 0) }
}

export function folderSize(folder: string, limit = 200_000): { bytes: number; completo: boolean } {
  let bytes = 0
  let seen = 0
  const stackTrace = [folder]
  while (stackTrace.length) {
    const current = stackTrace.pop() as string
    let names: string[]
    try {
      names = readdirSync(current)
    } catch {
      continue
    }
    for (const n of names) {
      if (++seen > limit) return { bytes, completo: false }
      const path = join(current, n)
      try {
        const s = lstatSync(path)
        if (s.isDirectory()) stackTrace.push(path)
        else if (s.isFile()) bytes += s.size
      } catch {}
    }
  }
  return { bytes, completo: true }
}

export interface ServerOccupancy {
  partes: {
    id: 'banco' | 'copias' | 'arquivos' | 'agentes' | 'voz' | 'outros'
    nome: string
    bytes: number
  }[]
  copiasAntigas: number
  completo: boolean
}

export function occupancy(dataDir: string): ServerOccupancy {
  const known: [ServerOccupancy['partes'][number]['id'], string, string][] = [
    ['copias', 'Database backups', 'copias'],
    ['arquivos', 'Conversation files', 'anexos'],
    ['agentes', 'Agent folders', 'agentes'],
    ['voz', 'Voice models', 'voz'],
  ]
  let completo = true
  const parts: ServerOccupancy['partes'] = []
  let database = 0
  for (const f of ['broto.db', 'broto.db-wal', 'broto.db-shm'])
    try {
      database += statSync(join(dataDir, f)).size
    } catch {}
  parts.push({ id: 'banco', nome: 'Banco', bytes: database })
  for (const [id, name, folder] of known) {
    const t = folderSize(join(dataDir, folder))
    completo &&= t.completo
    parts.push({ id, nome: name, bytes: t.bytes })
  }
  const total = folderSize(dataDir)
  completo &&= total.completo
  const somadas = parts.reduce((n, p) => n + p.bytes, 0)
  parts.push({ id: 'outros', nome: 'Others', bytes: Math.max(0, total.bytes - somadas) })
  const oldCopies = copyList(copyFolder(dataDir))
    .slice(2)
    .reduce((n, c) => n + c.bytes, 0)
  return { partes: parts.sort((a, b) => b.bytes - a.bytes), copiasAntigas: oldCopies, completo }
}
