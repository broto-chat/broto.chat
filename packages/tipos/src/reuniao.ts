import type { Id } from './id'
import { comTextos } from './textosLazy'

export type EstadoReuniao = 'gravando' | 'resumindo' | 'pronta' | 'falhou'

export type LadoDaFala = 'eu' | 'outros'

export interface EventoDaReuniao {
  id: string
  provedor: 'google'
  link: string | null
  participantes: { nome: string | null; email: string }[]
  serie?: string | null
}

export interface Reuniao {
  id: Id
  workspaceId: Id
  pessoaId: Id
  titulo: string
  inicio: number
  fim: number | null
  estado: EstadoReuniao
  notas: string
  notasInicio: string
  serie: string | null
  resumo: string | null
  modelo: ModeloReuniao
  erro: string | null
  evento: EventoDaReuniao | null
  criadaEm: number
}

export interface TrechoReuniao {
  id: Id
  reuniaoId: Id
  quem: LadoDaFala
  inicioMs: number
  fimMs: number
  texto: string
}

export const TRECHO_REUNIAO_MINIMO_MS = 3000
export const TRECHO_REUNIAO_ALVO_MS = 20_000
export const TRECHO_REUNIAO_MAXIMO_MS = 25_000
export const REUNIAO_MAXIMA_MS = 4 * 60 * 60_000

export interface EventoAgenda {
  id: string
  titulo: string
  inicio: number
  fim: number
  diaInteiro: boolean
  link: string | null
  participantes: { nome: string | null; email: string }[]
  recusado: boolean
  reuniaoId: string | null
  serie?: string | null
}

export interface SituacaoAgenda {
  disponivel: boolean
  conectada: boolean
  email: string | null
  eventos: EventoAgenda[]
  erro: string | null
}

export const AVISO_REUNIAO_ANTES_MS = 5 * 60_000

export type ModeloReuniao = 'geral' | 'daily' | 'um-a-um' | 'cliente' | 'entrevista' | 'planejamento'

export const MODELOS_REUNIAO: { id: ModeloReuniao; nome: string; secoes: string }[] = [
  comTextos(
    { id: 'geral' as const },
    { nome: 'meetingTemplates.general.name', secoes: 'meetingTemplates.general.sections' },
  ),
  comTextos(
    { id: 'daily' as const },
    { nome: 'meetingTemplates.daily.name', secoes: 'meetingTemplates.daily.sections' },
  ),
  comTextos(
    { id: 'um-a-um' as const },
    { nome: 'meetingTemplates.oneOnOne.name', secoes: 'meetingTemplates.oneOnOne.sections' },
  ),
  comTextos(
    { id: 'cliente' as const },
    { nome: 'meetingTemplates.customer.name', secoes: 'meetingTemplates.customer.sections' },
  ),
  comTextos(
    { id: 'entrevista' as const },
    { nome: 'meetingTemplates.interview.name', secoes: 'meetingTemplates.interview.sections' },
  ),
  comTextos(
    { id: 'planejamento' as const },
    { nome: 'meetingTemplates.planning.name', secoes: 'meetingTemplates.planning.sections' },
  ),
]

export interface PerguntaReuniao {
  pergunta: string
  resposta: string
}

export interface AudioDeReuniao {
  id: Id
  reuniaoId: Id
  quem: LadoDaFala
  inicioMs: number
  fimMs: number
  tipo: string
  estado: 'pendente' | 'feito' | 'vazio' | 'falhou'
  tentativas: number
  erro: string | null
  criadoEm: number
}

export const TENTATIVAS_DO_TRECHO = 6
export const DIAS_DO_AUDIO_DA_REUNIAO = 30

export interface AcaoDeReuniao {
  id: Id
  reuniaoId: Id
  texto: string
  dono: string | null
  prazo: string | null
  feita: boolean
  tarefaId: Id | null
  criadaEm: number
}

export interface ResumoDeReuniao {
  id: Id
  modelo: ModeloReuniao
  texto: string
  criadoEm: number
}

export interface ResumoAntes {
  abertura: string
  pontos: string[]
  de: { id: Id; titulo: string; inicio: number }[]
}
