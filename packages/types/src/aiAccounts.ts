import type { Id } from './id'
import type { Provider } from './providers'

export type RuntimeLocal = 'ollama' | 'lmstudio' | 'outro'

export type AiAccountState = 'active' | 'limit' | 'invalid' | 'disabled'

export interface Integration {
  id: Id
  workspaceId: Id
  nome: string
  descricao: string
  canais: Id[]
  prefixo: string
  criadoPor: Id | null
  criadoEm: number
  usadaEm: number | null
  revogadaEm: number | null
}

export interface AiAccount {
  id: Id
  workspaceId: Id
  provedor: Provider
  apelido: string
  email: string
  plano: string
  ordem: number
  estado: AiAccountState
  limiteAte: number | null
  ultimos4: string
  runtime?: RuntimeLocal | ''
  enderecoBase?: string
  modelo?: string
  criadoPor: Id | null
  criadoEm: number
  atualizadoEm: number
  removidaEm: number | null
  motivo?: string | null
}

export type AccountWindowKind = 'janela5h' | 'semana'

export interface AccountWindow {
  tipo: AccountWindowKind
  percentual: number
  voltaEm: number | null
}

export interface AiAccountWindowUsage {
  execucoes: number
  entrada: number
  saida: number
  percentual: number | null
  voltaEm: number | null
}

export interface AiAccountUsage {
  contaId: Id
  janela5h: AiAccountWindowUsage
  semana: AiAccountWindowUsage
  agentes: Id[]
}
