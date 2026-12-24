import type { Id } from './id'

export interface ItemCofre {
  id: Id
  workspaceId: Id
  tipo: 'login' | 'chave'
  nome: string
  site: string
  usuario: string
  descricao: string
  agentes: Id[] | null
  criadoPor: Id | null
  criadoEm: number
  atualizadoEm: number
  usadoEm: number | null
  expiraEm: number | null
}
