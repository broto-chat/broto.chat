export type DestinoDaFalha = 'descarta' | 'disco_cheio' | 'tenta_de_novo' | 'guarda'

export const TENTATIVAS_POR_TRECHO = 4
export const ESPERA_DISCO_CHEIO_MS = 60_000

export const AVISO_DISCO_CHEIO = 'meetings.upload.diskFull'
export const AVISO_SEM_CONEXAO = 'meetings.upload.offline'
export const AVISO_GUARDADOS_AO_TERMINAR = 'meetings.upload.pending'

export function destinoDaFalha(status: number | null, tentativas: number): DestinoDaFalha {
  if (status === 404 || status === 409 || status === 415) return 'descarta'
  if (status === 507) return 'disco_cheio'
  return tentativas >= TENTATIVAS_POR_TRECHO ? 'guarda' : 'tenta_de_novo'
}
