export type InstallationMode = 'vps' | 'docker' | 'nenhum'

export interface ServerNews {
  versao: string
  notas: string
  endereco: string
  publicadaEm: number | null
}

export interface UpdateResult {
  ok: boolean
  versao: string | null
  erro: string | null
  em: number
}

export interface UpdateState {
  modo: InstallationMode
  atual: string
  nova: ServerNews | null
  procurouEm: number | null
  erro: string | null
  automatica: boolean
  podeAplicar: boolean
  comando: string | null
  atualizandoDesde: number | null
  resultado: UpdateResult | null
}
