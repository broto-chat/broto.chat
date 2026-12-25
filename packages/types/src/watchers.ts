import type { Id } from './id'

export interface Watcher {
  id: Id
  workspaceId: Id
  agenteId: Id
  conversaId: Id | null
  threadId: Id | null
  pessoaId: Id | null
  tipo: 'process' | 'hook' | 'page'
  alvo: Record<string, unknown>
  motivo: string
  estado: 'active' | 'fired' | 'expired' | 'canceled'
  proximaEm: number
  expiraEm: number
  criadoEm: number
  disparouEm: number | null
  stoppedAt?: number
}

export interface StoppedWatcher {
  id: Id
  agenteId: Id
  tipo: Watcher['tipo']
  motivo: string
  nome: string
  stoppedAt: number
}
