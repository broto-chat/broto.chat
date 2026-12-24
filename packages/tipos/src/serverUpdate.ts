export type ModoInstalacao = 'vps' | 'docker' | 'nenhum'

export interface NovidadeServidor {
  versao: string
  notas: string
  endereco: string
  publicadaEm: number | null
}

export interface ResultadoAtualizacao {
  ok: boolean
  versao: string | null
  erro: string | null
  em: number
}

export interface EstadoAtualizacao {
  modo: ModoInstalacao
  atual: string
  nova: NovidadeServidor | null
  procurouEm: number | null
  erro: string | null
  automatica: boolean
  podeAplicar: boolean
  comando: string | null
  atualizandoDesde: number | null
  resultado: ResultadoAtualizacao | null
}
