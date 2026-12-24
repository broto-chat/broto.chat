import type { Delegation, Effect, InputEventRecord, Run } from '@broto/types'

export type CapacidadeLocal = 'bom_com_ferramentas' | 'so_conversa' | 'nao_testado'

export interface ModeloLocal {
  id: string
  capacidade?: CapacidadeLocal
  aviso?: string
}

export interface RuntimeEncontrado {
  nome: string
  base: string
  modelos: ModeloLocal[]
}

export interface ResultadoModelosLocais {
  runtimes: RuntimeEncontrado[]
}

export interface DetalheDaExecucao {
  execucao: Run
  eventos: InputEventRecord[]
  efeitos: Effect[]
  delegacoes: Delegation[]
  origem: Delegation | null
}

export interface ConviteAberto {
  token: string
  email: string
  workspace: string
}
