import type { Id } from './id'

export type PapelAutoria = 'criou_ramo' | 'abriu_pr' | 'conferiu' | 'pediu_juntar' | 'empurrou'

export const NOMES_DA_AUTORIA: Record<PapelAutoria, string> = {
  criou_ramo: 'criou o ramo',
  abriu_pr: 'abriu o PR',
  conferiu: 'conferiu como autor',
  pediu_juntar: 'pediu para juntar',
  empurrou: 'empurrou commits',
}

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
