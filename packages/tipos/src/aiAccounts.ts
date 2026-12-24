import type { Id } from './id'
import type { Provedor } from './provedores'

export type RuntimeLocal = 'ollama' | 'lmstudio' | 'outro'

export type EstadoContaIa = 'active' | 'limit' | 'invalid' | 'disabled'

export interface Integracao {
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

export interface ContaIa {
  id: Id
  workspaceId: Id
  provedor: Provedor
  apelido: string
  email: string
  plano: string
  ordem: number
  estado: EstadoContaIa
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
