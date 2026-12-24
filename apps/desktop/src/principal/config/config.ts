import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { NotchSize } from '@broto/types'
import { type UpdateChannel, validChannel } from '@broto/types/versions'
import { app, safeStorage } from 'electron'
import { appAdhoc } from '../seguranca/assinaturaApp'
import { abreToken, type CofreDoSistema, guardaToken, tokensForaDoCofre } from './tokenDaMaquina'

export type Modo = 'local' | 'servidor' | 'nuvem'

export type Alcance =
  { tipo: 'local' } | { tipo: 'tailscale' } | { tipo: 'funnel' } | { tipo: 'endereco'; endereco: string }

export interface MaquinaDoApp {
  servidor: string
  workspaceId: string
  workspaceNome: string
  maquinaId: string
  token: string
  ligada: boolean
}

export interface ConfigApp {
  modo: Modo | null
  endereco: string
  servidores: string[]
  alcance: Alcance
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
  maquinas: MaquinaDoApp[]
}

const PADRAO: ConfigApp = {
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

const arquivo = () => join(app.getPath('userData'), 'app.json')
let atual: ConfigApp | null = null

export function config(): ConfigApp {
  if (atual) return atual
  try {
    const lido = existsSync(arquivo())
      ? (JSON.parse(readFileSync(arquivo(), 'utf8')) as Partial<ConfigApp>)
      : {}
    atual = {
      ...PADRAO,
      ...lido,
      copias: { ...PADRAO.copias, ...lido.copias },
      atualizacao: { ...PADRAO.atualizacao, ...lido.atualizacao },
    }
  } catch {
    atual = structuredClone(PADRAO)
  }
  if (!validChannel(atual.atualizacao.canal)) atual.atualizacao.canal = 'estavel'
  const r = atual.atualizacao.recusadas
  atual.atualizacao.recusadas = Array.isArray(r) ? r.filter((v) => typeof v === 'string') : []
  const s = atual.servidores
  atual.servidores = Array.isArray(s) ? s.filter((v) => typeof v === 'string') : []
  if (atual.modo === null && existsSync(join(app.getPath('userData'), 'dados', 'broto.db')))
    atual.modo = 'local'
  return atual
}

export function salva(muda: Partial<ConfigApp>): ConfigApp {
  atual = { ...config(), ...muda }
  const tmp = `${arquivo()}.novo`
  writeFileSync(tmp, JSON.stringify(atual, null, 2), { mode: 0o600 })
  renameSync(tmp, arquivo())
  return atual
}

const cofre: CofreDoSistema = {
  disponivel: () => safeStorage.isEncryptionAvailable(),
  cifra: (t) => safeStorage.encryptString(t).toString('base64'),
  decifra: (g) => safeStorage.decryptString(Buffer.from(g, 'base64')),
}

export const cifra = async (t: string) => guardaToken(t, await appAdhoc(), cofre)

export const decifra = (t: string) => abreToken(t, cofre)

export async function tiraTokensDoCofre() {
  if (!(await appAdhoc())) return
  const antes = config().maquinas
  const maquinas = tokensForaDoCofre(antes, cofre)
  if (maquinas.some((m, i) => m !== antes[i])) salva({ maquinas })
}

export const horaDasCopias = (hora: unknown): { hora?: number } =>
  Number.isInteger(hora) && (hora as number) >= 0 && (hora as number) < 24 ? { hora: hora as number } : {}
