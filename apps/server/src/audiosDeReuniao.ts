import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const idDentroDaPasta = (id: string) => {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('id inválido')
  return id
}

export const pastaDaReuniao = (dataDir: string, reuniaoId: string) =>
  join(dataDir, 'reunioes', idDentroDaPasta(reuniaoId))

export function guardaAudio(dataDir: string, reuniaoId: string, id: string, bytes: Uint8Array) {
  const pasta = pastaDaReuniao(dataDir, reuniaoId)
  mkdirSync(pasta, { recursive: true, mode: 0o700 })
  writeFileSync(join(pasta, `${idDentroDaPasta(id)}.audio`), bytes, { mode: 0o600 })
}

export function leAudio(dataDir: string, reuniaoId: string, id: string): Uint8Array | null {
  const arquivo = join(pastaDaReuniao(dataDir, reuniaoId), `${idDentroDaPasta(id)}.audio`)
  return existsSync(arquivo) ? new Uint8Array(readFileSync(arquivo)) : null
}

export function apagaAudios(dataDir: string, reuniaoId: string) {
  rmSync(pastaDaReuniao(dataDir, reuniaoId), { recursive: true, force: true })
}
