import type { AutonomyPolicy } from './autonomy'
import type { Id } from './id'
import type { Effort, Provider } from './providers'
import type { WhoSpeaks } from './team'
import type { Access } from './tools'

export type AgentState = 'idle' | 'thinking' | 'working' | 'waiting' | 'replied' | 'failed' | 'sleeping'

export const BROTO_STATE: Record<AgentState, string> = {
  idle: 'idle',
  thinking: 'pensando',
  working: 'trabalhando',
  waiting: 'esperando',
  replied: 'respondeu',
  failed: 'falhou',
  sleeping: 'dormindo',
}

export interface Agent {
  id: Id
  workspaceId: Id
  nome: string
  funcao: string
  cor: string
  expressao: string
  instrucoes: string
  provedor: Provider
  modelo: string
  esforco: Effort
  reserva: { provedor: Provider; modelo: string } | null
  acessos: Record<string, Access>
  sempreAprovado: string[]
  autonomia: AutonomyPolicy
  estado: AgentState
  estadoDesde: number
  atividade: string
  responsavelId: Id | null
  setorId: Id | null
  respondeA: Id | null
  quemFala: WhoSpeaks
  chapeu: string
  criadoPor: Id | null
  maquinaId: Id | null
  pausado: boolean
  somenteLocal: boolean
  modeloReserva: { provedor: Provider; modelo: string; contaId?: string | null }[]
  contaIaId: Id | null
  politicaTroca: 'ask' | 'automatic' | 'never'
  limiteMensal: number | null
  limiteExecucoes: number | null
  sitesLiberados: string[] | null
  arquivado: boolean
  criadoEm: number
}
