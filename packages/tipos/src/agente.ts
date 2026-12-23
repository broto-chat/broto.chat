import type { PoliticaAutonomia } from './autonomia'
import type { QuemFala } from './equipe'
import type { Acesso } from './ferramentas'
import type { Id } from './id'
import type { Esforco, Provedor } from './provedores'

export type EstadoAgente =
  'parado' | 'pensando' | 'trabalhando' | 'esperando' | 'respondeu' | 'falhou' | 'dormindo'

export const ESTADO_BROTO: Record<EstadoAgente, string> = {
  parado: 'idle',
  pensando: 'pensando',
  trabalhando: 'trabalhando',
  esperando: 'esperando',
  respondeu: 'respondeu',
  falhou: 'falhou',
  dormindo: 'dormindo',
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
  politicaTroca: 'perguntar' | 'automatico' | 'nunca'
  limiteMensal: number | null
  limiteExecucoes: number | null
  sitesLiberados: string[] | null
  arquivado: boolean
  criadoEm: number
}
