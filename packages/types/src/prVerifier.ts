import type { Id } from './id'
import { translatedRecord } from './translatedRecord'

export type AuthorshipRole = 'created_branch' | 'opened_pr' | 'checked' | 'asked_to_merge' | 'pushed'

export const AUTHORSHIP_NAMES: Record<AuthorshipRole, string> = translatedRecord({
  created_branch: 'authorship.createdBranch',
  opened_pr: 'authorship.openedPr',
  checked: 'authorship.checkedAsAuthor',
  asked_to_merge: 'authorship.askedToMerge',
  pushed: 'authorship.pushed',
})

export const VALID_VERDICT_BY_MS = 6 * 3_600_000

export interface PrAuthorship {
  workspaceId: Id
  repositorio: string
  ramo: string | null
  patchId: string | null
  agenteId: Id
  papel: AuthorshipRole
  numero: number | null
  em: number
}

export interface PrVerdict {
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

export type CheckRequestState = 'requested' | 'no_candidate' | 'exhausted' | 'no_verdict' | 'answered'

export interface CheckRequest {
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
  estado: CheckRequestState
  criadoEm: number
  atualizadoEm: number
}
