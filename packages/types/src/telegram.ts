import type { Id } from './id'

export interface ChatTelegram {
  id: Id
  workspaceId: Id
  pessoaId: Id
  agenteId: Id
  conversaId: Id
  chatId: string
  nomeChat: string
  criadoEm: number
}
