import type { Id } from './id'
import { registroTraduzido } from './registroTraduzido'

export type PapelAutoria = 'created_branch' | 'opened_pr' | 'checked' | 'asked_to_merge' | 'pushed'

export const NOMES_DA_AUTORIA: Record<PapelAutoria, string> = registroTraduzido({
  created_branch: 'authorship.createdBranch',
  opened_pr: 'authorship.openedPr',
  checked: 'authorship.checkedAsAuthor',
  asked_to_merge: 'authorship.askedToMerge',
  pushed: 'authorship.pushed',
})

export const VEREDITO_VALE_POR_MS = 6 * 3_600_000

export interface AutoriaPr {
  workspaceId: Id
  repositorio: string
  ramo: string | null
  patchId: string | null
  agenteId: Id
  papel: PapelAutoria
  numero: number | null
  em: number
}

export interface VereditoPr {
  id: Id
  workspaceId: Id
  repositorio: string
  numero: number
  ramo: string
  patchId: string
  sha: string
  verificadorId: Id
  verificador: string
  aprovado: boolean
  motivo: string
  auditoria: string
  prova: string
  em: number
  valeAte: number
}

export type EstadoPedidoVerificacao = 'requested' | 'no_candidate' | 'exhausted' | 'no_verdict' | 'answered'

export interface PedidoVerificacao {
  id: Id
  workspaceId: Id
  repositorio: string
  numero: number
  ramo: string
  patchId: string
  autorId: Id
  verificadorId: Id | null
  tarefaId: Id | null
  pessoaId: Id | null
  origemConversaId: Id | null
  origemTarefaId: Id | null
  estado: EstadoPedidoVerificacao
  criadoEm: number
  atualizadoEm: number
}
