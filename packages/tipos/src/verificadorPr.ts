import type { Id } from './id'
import { registroTraduzido } from './registroTraduzido'

export type PapelAutoria = 'criou_ramo' | 'abriu_pr' | 'conferiu' | 'pediu_juntar' | 'empurrou'

export const NOMES_DA_AUTORIA: Record<PapelAutoria, string> = registroTraduzido({
  criou_ramo: 'authorship.createdBranch',
  abriu_pr: 'authorship.openedPr',
  conferiu: 'authorship.checkedAsAuthor',
  pediu_juntar: 'authorship.askedToMerge',
  empurrou: 'authorship.pushed',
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

export type EstadoPedidoVerificacao = 'pedido' | 'sem_candidato' | 'esgotado' | 'sem_veredito' | 'respondido'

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
