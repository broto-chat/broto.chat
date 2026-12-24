import type { Id } from './id'
import { withTexts } from './lazyTexts'

export type MeetingState = 'recording' | 'summarizing' | 'ready' | 'failed'

export type SpeechSide = 'eu' | 'outros'

export interface MeetingEvent {
  id: string
  provedor: 'google'
  link: string | null
  participantes: { nome: string | null; email: string }[]
  serie?: string | null
}

export interface Meeting {
  id: Id
  workspaceId: Id
  pessoaId: Id
  titulo: string
  inicio: number
  fim: number | null
  estado: MeetingState
  notas: string
  notasInicio: string
  serie: string | null
  resumo: string | null
  modelo: MeetingModel
  erro: string | null
  evento: MeetingEvent | null
  criadaEm: number
}

export interface MeetingSnippet {
  id: Id
  reuniaoId: Id
  quem: SpeechSide
  inicioMs: number
  fimMs: number
  texto: string
}

export const MINIMUM_MEETING_SNIPPET_MS = 3000
export const TARGET_MEETING_SNIPPET_MS = 20_000
export const MAXIMUM_MEETING_SNIPPET_MS = 25_000
export const MAXIMUM_MEETING_MS = 4 * 60 * 60_000

export interface EventSchedule {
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

export interface SituationSchedule {
  disponivel: boolean
  conectada: boolean
  email: string | null
  eventos: EventSchedule[]
  erro: string | null
}

export const MEETING_NOTICE_BEFORE_MS = 5 * 60_000

export type MeetingModel = 'general' | 'daily' | 'one-on-one' | 'client' | 'interview' | 'planning'

export const MEETING_MODELS: { id: MeetingModel; nome: string; secoes: string }[] = [
  withTexts(
    { id: 'general' as const },
    { nome: 'meetingTemplates.general.name', secoes: 'meetingTemplates.general.sections' },
  ),
  withTexts(
    { id: 'daily' as const },
    { nome: 'meetingTemplates.daily.name', secoes: 'meetingTemplates.daily.sections' },
  ),
  withTexts(
    { id: 'one-on-one' as const },
    { nome: 'meetingTemplates.oneOnOne.name', secoes: 'meetingTemplates.oneOnOne.sections' },
  ),
  withTexts(
    { id: 'client' as const },
    { nome: 'meetingTemplates.customer.name', secoes: 'meetingTemplates.customer.sections' },
  ),
  withTexts(
    { id: 'interview' as const },
    { nome: 'meetingTemplates.interview.name', secoes: 'meetingTemplates.interview.sections' },
  ),
  withTexts(
    { id: 'planning' as const },
    { nome: 'meetingTemplates.planning.name', secoes: 'meetingTemplates.planning.sections' },
  ),
]

export interface MeetingQuestion {
  pergunta: string
  resposta: string
}

export interface MeetingAudio {
  id: Id
  reuniaoId: Id
  quem: SpeechSide
  inicioMs: number
  fimMs: number
  tipo: string
  estado: 'pending' | 'done' | 'empty' | 'failed'
  tentativas: number
  erro: string | null
  criadoEm: number
}

export const SNIPPET_ATTEMPTS = 6
export const MEETING_AUDIO_DAYS = 30

export interface MeetingAction {
  id: Id
  reuniaoId: Id
  texto: string
  dono: string | null
  prazo: string | null
  feita: boolean
  tarefaId: Id | null
  criadaEm: number
}

export interface MeetingSummary {
  id: Id
  modelo: MeetingModel
  texto: string
  criadoEm: number
}

export interface SummaryBefore {
  abertura: string
  pontos: string[]
  de: { id: Id; titulo: string; inicio: number }[]
}
