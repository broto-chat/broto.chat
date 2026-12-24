import type { PoliticaAutonomia } from './autonomia'
import type { QuemFala } from './equipe'
import type { Acesso } from './ferramentas'
import type { Id } from './id'
import type { Esforco, Provedor } from './provedores'

export type EstadoAgente = 'idle' | 'thinking' | 'working' | 'waiting' | 'replied' | 'failed' | 'sleeping'

export const ESTADO_BROTO: Record<EstadoAgente, string> = {
  idle: 'idle',
  thinking: 'pensando',
  working: 'trabalhando',
  waiting: 'esperando',
  replied: 'respondeu',
  failed: 'falhou',
  sleeping: 'dormindo',
}

export interface Agente {
  id: Id
  workspaceId: Id
  nome: string
  funcao: string
  cor: string
  expressao: string
  instrucoes: string
  provedor: Provedor
  modelo: string
  esforco: Esforco
  reserva: { provedor: Provedor; modelo: string } | null
  acessos: Record<string, Acesso>
  sempreAprovado: string[]
  autonomia: PoliticaAutonomia
  estado: EstadoAgente
  estadoDesde: number
  atividade: string
  responsavelId: Id | null
  setorId: Id | null
  respondeA: Id | null
  quemFala: QuemFala
  chapeu: string
  criadoPor: Id | null
  maquinaId: Id | null
  pausado: boolean
  somenteLocal: boolean
  modeloReserva: { provedor: Provedor; modelo: string; contaId?: string | null }[]
  contaIaId: Id | null
  politicaTroca: 'ask' | 'automatic' | 'never'
  limiteMensal: number | null
  limiteExecucoes: number | null
  sitesLiberados: string[] | null
  arquivado: boolean
  criadoEm: number
}
