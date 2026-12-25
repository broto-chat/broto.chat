import {
  type AccountFailure,
  type Agent,
  canAskAgain,
  type Part,
  type Run,
  type WorkspaceLanguage,
} from '@broto/types'
import { type AccountError, errorMessage } from '../accountError'

export const waitingPart = (
  error: AccountError,
  agent: Agent,
  text: string,
  voltaEm = error.voltaEm,
): Part => ({
  tipo: 'error',
  texto: text,
  codigo: error.codigo,
  provedor: error.provedor,
  agentId: agent.id,
  waiting: true,
  ...(voltaEm ? { voltaEm } : {}),
})

export const failedPart = (
  error: AccountError,
  agent: Agent,
  run: Run,
  asked: boolean,
  zone: string,
  language: WorkspaceLanguage,
): Part => ({
  tipo: 'error',
  texto: errorMessage(error.codigo, error.provedor, error.voltaEm, zone, language),
  codigo: error.codigo,
  provedor: error.provedor,
  agentId: agent.id,
  ...(error.voltaEm ? { voltaEm: error.voltaEm } : {}),
  ...(error.codigo === 'falha_do_provedor' && asked && canAskAgain(run)
    ? { runId: run.id, askerId: run.pessoaId ?? undefined }
    : {}),
})

export const failureOf = (part: Part): AccountFailure | null =>
  part.tipo === 'error' && part.codigo
    ? { codigo: part.codigo, provedor: part.provedor, voltaEm: part.voltaEm }
    : null
