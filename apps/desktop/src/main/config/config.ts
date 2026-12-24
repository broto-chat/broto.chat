import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { NotchSize } from '@broto/types'
import { type UpdateChannel, validChannel } from '@broto/types/versions'
import { app, safeStorage } from 'electron'

export type Mode = 'local' | 'servidor' | 'nuvem'

export type Scope =
  { tipo: 'local' } | { tipo: 'tailscale' } | { tipo: 'funnel' } | { tipo: 'endereco'; endereco: string }

export interface AppMachine {
  servidor: string
  workspaceId: string
  workspaceNome: string
  maquinaId: string
  token: string
  ligada: boolean
}

export interface ConfigApp {
  modo: Mode | null
  endereco: string
  servidores: string[]
  alcance: Scope
  copias: { ligadas: boolean; hora: number; ultima: number | null; outraPasta: string | null }
  atualizacao: {
    automatica: boolean
    canal: UpdateChannel
    ultimaVerificacao: number | null
    disponivel: string | null
    recusadas: string[]
    desfeita: { de: string; para: string; em: number; avisada: boolean } | null
  }
  naoDormir: boolean
  notch: boolean | null
  notchTelas: number[] | null
  notchTamanho?: NotchSize | null
  appsSemChamada: string[]
  maquinas: AppMachine[]
}

const DEFAULT: ConfigApp = {
  modo: null,
  endereco: '',
  servidores: [],
  alcance: { tipo: 'local' },
  copias: { ligadas: true, hora: 3, ultima: null, outraPasta: null },
  atualizacao: {
    automatica: true,
    canal: 'estavel',
    ultimaVerificacao: null,
    disponivel: null,
    recusadas: [],
    desfeita: null,
  },
  naoDormir: true,
  notch: null,
  notchTelas: null,
  appsSemChamada: [],
  maquinas: [],
}

const file = () => join(app.getPath('userData'), 'app.json')
let current: ConfigApp | null = null

export function config(): ConfigApp {
  if (current) return current
  try {
    const read = existsSync(file()) ? (JSON.parse(readFileSync(file(), 'utf8')) as Partial<ConfigApp>) : {}
    current = {
      ...DEFAULT,
      ...read,
      copias: { ...DEFAULT.copias, ...read.copias },
      atualizacao: { ...DEFAULT.atualizacao, ...read.atualizacao },
    }
  } catch {
    current = structuredClone(DEFAULT)
  }
  if (!validChannel(current.atualizacao.canal)) current.atualizacao.canal = 'estavel'
  const r = current.atualizacao.recusadas
  current.atualizacao.recusadas = Array.isArray(r) ? r.filter((v) => typeof v === 'string') : []
  const s = current.servidores
  current.servidores = Array.isArray(s) ? s.filter((v) => typeof v === 'string') : []
  if (current.modo === null && existsSync(join(app.getPath('userData'), 'dados', 'broto.db')))
    current.modo = 'local'
  return current
}

export function save(change: Partial<ConfigApp>): ConfigApp {
  current = { ...config(), ...change }
  const tmp = `${file()}.novo`
  writeFileSync(tmp, JSON.stringify(current, null, 2), { mode: 0o600 })
  renameSync(tmp, file())
  return current
}

export const cipher = (t: string) =>
  safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(t).toString('base64') : `claro:${t}`

export const decrypt = (t: string) =>
  t.startsWith('claro:') ? t.slice(6) : safeStorage.decryptString(Buffer.from(t, 'base64'))

export const copyHour = (hour: unknown): { hora?: number } =>
  Number.isInteger(hour) && (hour as number) >= 0 && (hour as number) < 24 ? { hora: hour as number } : {}
