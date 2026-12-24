import { MACHINE_REFUSED_EXIT_CODE } from '@broto/types'

export const ESPERA_PARA_RELIGAR_MS = 10_000

export function depoisDeSair(codigo: number | null): { recusada: boolean; religaEm: number | null } {
  const recusada = codigo === MACHINE_REFUSED_EXIT_CODE
  return { recusada, religaEm: recusada ? null : ESPERA_PARA_RELIGAR_MS }
}
