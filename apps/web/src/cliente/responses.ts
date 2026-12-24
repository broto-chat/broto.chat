import type { Delegation, Effect, InputEventRecord, Run } from '@broto/types'

export type LocalCapacity = 'bom_com_ferramentas' | 'so_conversa' | 'nao_testado'

export interface LocalModel {
  id: string
  capacidade?: LocalCapacity
  aviso?: string
}

export interface FoundRuntime {
  nome: string
  base: string
  modelos: LocalModel[]
}

export interface LocalModelResult {
  runtimes: FoundRuntime[]
}

export interface RunDetails {
  execucao: Run
  eventos: InputEventRecord[]
  efeitos: Effect[]
  delegacoes: Delegation[]
  origem: Delegation | null
}

export interface OpenInvite {
  token: string
  email: string
  workspace: string
}
