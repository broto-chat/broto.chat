export type DestinoDaFalha = 'descarta' | 'disco_cheio' | 'tenta_de_novo' | 'guarda'

export const TENTATIVAS_POR_TRECHO = 4
export const ESPERA_DISCO_CHEIO_MS = 60_000

export const AVISO_DISCO_CHEIO =
  'O disco do servidor está cheio. A gravação continua e os trechos ficam guardados neste aparelho até liberar espaço.'
export const AVISO_SEM_CONEXAO =
  'Sem conexão com o servidor: os trechos ficam guardados e vão quando ela voltar.'
export const AVISO_GUARDADOS_AO_TERMINAR =
  'Ainda há trechos guardados neste aparelho. A reunião fica aberta: termine de novo quando o servidor voltar, para as notas saírem completas.'

export function destinoDaFalha(status: number | null, tentativas: number): DestinoDaFalha {
  if (status === 404 || status === 409 || status === 415) return 'descarta'
  if (status === 507) return 'disco_cheio'
  return tentativas >= TENTATIVAS_POR_TRECHO ? 'guarda' : 'tenta_de_novo'
}
