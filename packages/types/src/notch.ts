import { BROTO_HATS } from './appearance'
import type { Risk } from './run'
import type { WorkspaceLanguage } from './workspace'

export const NOTCH_LANGUAGES: readonly WorkspaceLanguage[] = ['en', 'pt-BR', 'es']

export const NOTCH_VERSION = 1

export const NOTCH_MAX_LINE = 64 * 1024

export const NOTCH_LIMITS = {
  id: 128,
  versao: 64,
  nome: 80,
  texto: 280,
  passo: 140,
  time: 32,
  pedidos: 50,
  execucoes: 20,
  opcoes: 6,
  opcao: 80,
  falar: 1000,
  fala: 600,
  n: 1_000_000,
  falasReuniao: 3,
  decorrido: 86_400,
  nivel: 10,
} as const

export type NotchBrotoState = 'trabalhando' | 'esperando' | 'dormindo'
export type NotchRisk = 'baixo' | 'medio' | 'alto'
export type NotchReaction = 'pedido' | 'entrega' | 'falha'

export const NOTCH_AGENT_COLORS = [
  'ouro',
  'orange',
  'rose',
  'violet',
  'bleu',
  'turquoise',
  'vert',
  'ambre',
  'rouge',
  'brun',
  'gris',
  'creme',
  'encre',
] as const

export interface NotchAgent {
  id: string
  nome: string
  estado: NotchBrotoState
  cor?: string
  chapeu?: string
}

export type NotchRequestType = 'aprovacao' | 'pergunta' | 'abrir'

export interface NotchRequest {
  id: string
  versao: string
  agente: string
  texto: string
  risco: NotchRisk
  tipo?: NotchRequestType
  opcoes?: string[]
  cor?: string
  chapeu?: string
}

export interface NotchArm {
  nome: string
  cor?: string
  chapeu?: string
  trabalhando: number
}

export type NotchSpeechState = 'enviando' | 'respondeu' | 'recusada' | 'erro'

export interface NotchRun {
  id: string
  agente: string
  passo: string
}

export type NotchDecisionResult = 'feita' | 'mudou' | 'erro'

export type NotchMeetingState = 'gravando' | 'terminando' | 'escrevendo'

export interface NotchMeetingSpeech {
  eu: boolean
  texto: string
}

export interface NotchMeeting {
  estado: NotchMeetingState
  titulo: string
  decorrido: number
  nivel: number
  chamada: boolean
  falas: NotchMeetingSpeech[]
}

export type NotchInviteReason = 'agenda' | 'chamada' | 'fim'

export interface NotchInvite {
  id: string
  motivo: NotchInviteReason
  titulo: string
  detalhe?: string
  link: boolean
  app?: string
}

export interface MicrophoneApp {
  id: string
  nome: string
}

export type NotchInput =
  | { v: 1; tipo: 'estado'; time: NotchAgent[]; pedeVoce: number }
  | { v: 1; tipo: 'pedidos'; lista: NotchRequest[] }
  | { v: 1; tipo: 'execucoes'; lista: NotchRun[] }
  | { v: 1; tipo: 'reacao'; agente: string; reacao: NotchReaction; texto: string }
  | { v: 1; tipo: 'decisao'; id: string; resultado: NotchDecisionResult }
  | ({ v: 1; tipo: 'braco' } & NotchArm)
  | { v: 1; tipo: 'fala'; n: number; estado: NotchSpeechState; texto?: string }
  | { v: 1; tipo: 'telas'; ids: number[] | null }
  | {
      v: 1
      tipo: 'prefs'
      olhosSeguem: boolean
      reacoes: 'todas' | 'poucas' | 'nenhuma'
      escala?: number
      idioma?: WorkspaceLanguage
    }
  | { v: 1; tipo: 'esquecer' }
  | { v: 1; tipo: 'reuniao'; reuniao: NotchMeeting | null }
  | { v: 1; tipo: 'convite'; convite: NotchInvite | null }
  | { v: 1; tipo: 'encerrar' }

export type NotchOutput =
  | { v: 1; tipo: 'pronto'; versoes: number[] }
  | { v: 1; tipo: 'permitir'; id: string; versao: string }
  | { v: 1; tipo: 'recusar'; id: string; versao: string }
  | { v: 1; tipo: 'abrir'; id: string | null }
  | { v: 1; tipo: 'responder'; id: string; opcao: number }
  | { v: 1; tipo: 'falar'; n: number; texto: string }
  | { v: 1; tipo: 'gravar'; id: string | null; entrar: boolean }
  | { v: 1; tipo: 'terminar' }
  | { v: 1; tipo: 'abrirReuniao' }
  | { v: 1; tipo: 'esconder' }
  | { v: 1; tipo: 'dispensar'; id: string }
  | { v: 1; tipo: 'microfone'; emUso: boolean; apps?: MicrophoneApp[] }
  | { v: 1; tipo: 'ignorar'; id: string }
  | { v: 1; tipo: 'erro'; motivo: NotchErrorReason; recebida?: number }

export type NotchErrorReason = 'versao_desconhecida' | 'invalida' | 'longa'

export type NotchReading<T> =
  { ok: true; mensagem: T } | { ok: false; motivo: NotchErrorReason; recebida?: number }

const ID = /^[A-Za-z0-9_.:-]{1,128}$/
const VERSION = /^[A-Za-z0-9_-]{1,64}$/
const STATES: readonly string[] = ['trabalhando', 'esperando', 'dormindo']
const RISKS: readonly string[] = ['baixo', 'medio', 'alto']
const REACTIONS: readonly string[] = ['pedido', 'entrega', 'falha']
const RESULTS: readonly string[] = ['feita', 'mudou', 'erro']
const REQUEST_TYPES: readonly string[] = ['aprovacao', 'pergunta', 'abrir']
const SPEECH_STATES: readonly string[] = ['enviando', 'respondeu', 'recusada', 'erro']
const MEETING_STATES: readonly string[] = ['gravando', 'terminando', 'escrevendo']
const INVITE_REASONS: readonly string[] = ['agenda', 'chamada', 'fim']

type Obj = Record<string, unknown>

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const isId = (x: unknown): x is string => typeof x === 'string' && ID.test(x)
const isVersion = (x: unknown): x is string => typeof x === 'string' && VERSION.test(x)
function withoutControl(x: string): boolean {
  for (let i = 0; i < x.length; i++) {
    const c = x.charCodeAt(i)
    if (c < 0x20 || c === 0x7f) return false
  }
  return true
}

const isText = (x: unknown, max: number): x is string =>
  typeof x === 'string' && x.length > 0 && x.length <= max && withoutControl(x)
const isInteger = (x: unknown, max: number): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max

function fieldOnly(o: Obj, fields: string[]): boolean {
  return Object.keys(o).every((k) => fields.includes(k))
}

function isAgent(x: unknown): x is NotchAgent {
  return (
    isObj(x) &&
    fieldOnly(x, ['id', 'nome', 'estado', 'cor', 'chapeu']) &&
    isColor(x.cor) &&
    isHat(x.chapeu) &&
    isId(x.id) &&
    isText(x.nome, NOTCH_LIMITS.nome) &&
    typeof x.estado === 'string' &&
    STATES.includes(x.estado)
  )
}

const isColor = (x: unknown) =>
  x === undefined || (typeof x === 'string' && (NOTCH_AGENT_COLORS as readonly string[]).includes(x))

const isHat = (x: unknown) =>
  x === undefined || (typeof x === 'string' && (BROTO_HATS as readonly string[]).includes(x))

function isRequest(x: unknown): x is NotchRequest {
  if (
    !isObj(x) ||
    !fieldOnly(x, ['id', 'versao', 'agente', 'texto', 'risco', 'tipo', 'opcoes', 'cor', 'chapeu']) ||
    !isId(x.id) ||
    !isVersion(x.versao) ||
    !isText(x.agente, NOTCH_LIMITS.nome) ||
    !isText(x.texto, NOTCH_LIMITS.texto) ||
    typeof x.risco !== 'string' ||
    !RISKS.includes(x.risco) ||
    !isColor(x.cor) ||
    !isHat(x.chapeu)
  )
    return false
  const type = x.tipo ?? 'aprovacao'
  if (typeof type !== 'string' || !REQUEST_TYPES.includes(type)) return false
  if (type !== 'pergunta') return x.opcoes === undefined
  return (
    Array.isArray(x.opcoes) &&
    x.opcoes.length > 0 &&
    x.opcoes.length <= NOTCH_LIMITS.opcoes &&
    x.opcoes.every((o) => isText(o, NOTCH_LIMITS.opcao))
  )
}

function isRun(x: unknown): x is NotchRun {
  return (
    isObj(x) &&
    fieldOnly(x, ['id', 'agente', 'passo']) &&
    isId(x.id) &&
    isText(x.agente, NOTCH_LIMITS.nome) &&
    isText(x.passo, NOTCH_LIMITS.passo)
  )
}

const isList = <T>(x: unknown, max: number, item: (y: unknown) => y is T): x is T[] =>
  Array.isArray(x) && x.length <= max && x.every(item)

function isMeetingSpeech(x: unknown): x is NotchMeetingSpeech {
  return (
    isObj(x) &&
    fieldOnly(x, ['eu', 'texto']) &&
    typeof x.eu === 'boolean' &&
    isText(x.texto, NOTCH_LIMITS.texto)
  )
}

function isMeeting(x: unknown): x is NotchMeeting {
  return (
    isObj(x) &&
    fieldOnly(x, ['estado', 'titulo', 'decorrido', 'nivel', 'chamada', 'falas']) &&
    typeof x.estado === 'string' &&
    MEETING_STATES.includes(x.estado) &&
    isText(x.titulo, NOTCH_LIMITS.nome) &&
    isInteger(x.decorrido, NOTCH_LIMITS.decorrido) &&
    isInteger(x.nivel, NOTCH_LIMITS.nivel) &&
    typeof x.chamada === 'boolean' &&
    isList(x.falas, NOTCH_LIMITS.falasReuniao, isMeetingSpeech)
  )
}

function isInvite(x: unknown): x is NotchInvite {
  return (
    isObj(x) &&
    fieldOnly(x, ['id', 'motivo', 'titulo', 'detalhe', 'link', 'app']) &&
    isId(x.id) &&
    typeof x.motivo === 'string' &&
    INVITE_REASONS.includes(x.motivo) &&
    isText(x.titulo, NOTCH_LIMITS.nome) &&
    (x.detalhe === undefined || isText(x.detalhe, NOTCH_LIMITS.nome)) &&
    (x.app === undefined || isText(x.app, NOTCH_LIMITS.nome)) &&
    typeof x.link === 'boolean'
  )
}

const isAppInMicrophone = (x: unknown): x is MicrophoneApp =>
  isObj(x) && fieldOnly(x, ['id', 'nome']) && isId(x.id) && isText(x.nome, NOTCH_LIMITS.nome)

function envelope(line: string): NotchReading<Obj> {
  if (line.length > NOTCH_MAX_LINE) return { ok: false, motivo: 'longa' }
  let data: unknown
  try {
    data = JSON.parse(line)
  } catch {
    return { ok: false, motivo: 'invalida' }
  }
  if (!isObj(data)) return { ok: false, motivo: 'invalida' }
  if (typeof data.v !== 'number' || !Number.isInteger(data.v)) return { ok: false, motivo: 'invalida' }
  if (data.v !== NOTCH_VERSION) return { ok: false, motivo: 'versao_desconhecida', recebida: data.v }
  if (typeof data.tipo !== 'string') return { ok: false, motivo: 'invalida' }
  return { ok: true, mensagem: data }
}

export function readNotchInput(line: string): NotchReading<NotchInput> {
  const e = envelope(line)
  if (!e.ok) return e
  const m = e.mensagem
  const validate = (() => {
    switch (m.tipo) {
      case 'estado':
        return (
          fieldOnly(m, ['v', 'tipo', 'time', 'pedeVoce']) &&
          isList(m.time, NOTCH_LIMITS.time, isAgent) &&
          isInteger(m.pedeVoce, 9999)
        )
      case 'pedidos':
        return fieldOnly(m, ['v', 'tipo', 'lista']) && isList(m.lista, NOTCH_LIMITS.pedidos, isRequest)
      case 'execucoes':
        return fieldOnly(m, ['v', 'tipo', 'lista']) && isList(m.lista, NOTCH_LIMITS.execucoes, isRun)
      case 'reacao':
        return (
          fieldOnly(m, ['v', 'tipo', 'agente', 'reacao', 'texto']) &&
          isText(m.agente, NOTCH_LIMITS.nome) &&
          typeof m.reacao === 'string' &&
          REACTIONS.includes(m.reacao) &&
          isText(m.texto, NOTCH_LIMITS.texto)
        )
      case 'decisao':
        return (
          fieldOnly(m, ['v', 'tipo', 'id', 'resultado']) &&
          isId(m.id) &&
          typeof m.resultado === 'string' &&
          RESULTS.includes(m.resultado)
        )
      case 'braco':
        return (
          fieldOnly(m, ['v', 'tipo', 'nome', 'cor', 'chapeu', 'trabalhando']) &&
          isHat(m.chapeu) &&
          isText(m.nome, NOTCH_LIMITS.nome) &&
          isColor(m.cor) &&
          isInteger(m.trabalhando, 9999)
        )
      case 'fala':
        return (
          fieldOnly(m, ['v', 'tipo', 'n', 'estado', 'texto']) &&
          isInteger(m.n, NOTCH_LIMITS.n) &&
          (m.n as number) > 0 &&
          typeof m.estado === 'string' &&
          SPEECH_STATES.includes(m.estado) &&
          (m.estado === 'respondeu' ? isText(m.texto, NOTCH_LIMITS.fala) : m.texto === undefined)
        )
      case 'telas':
        return (
          fieldOnly(m, ['v', 'tipo', 'ids']) &&
          'ids' in m &&
          (m.ids === null ||
            (Array.isArray(m.ids) && m.ids.length <= 16 && m.ids.every((x) => isInteger(x, 4_294_967_295))))
        )
      case 'prefs':
        return (
          fieldOnly(m, ['v', 'tipo', 'olhosSeguem', 'reacoes', 'escala', 'idioma']) &&
          typeof m.olhosSeguem === 'boolean' &&
          typeof m.reacoes === 'string' &&
          ['todas', 'poucas', 'nenhuma'].includes(m.reacoes) &&
          (m.escala === undefined || (typeof m.escala === 'number' && m.escala >= 0.8 && m.escala <= 1.3)) &&
          (m.idioma === undefined ||
            (typeof m.idioma === 'string' && (NOTCH_LANGUAGES as readonly string[]).includes(m.idioma)))
        )
      case 'reuniao':
        return fieldOnly(m, ['v', 'tipo', 'reuniao']) && (m.reuniao === null || isMeeting(m.reuniao))
      case 'convite':
        return fieldOnly(m, ['v', 'tipo', 'convite']) && (m.convite === null || isInvite(m.convite))
      case 'esquecer':
      case 'encerrar':
        return fieldOnly(m, ['v', 'tipo'])
      default:
        return false
    }
  })()
  return validate ? { ok: true, mensagem: m as unknown as NotchInput } : { ok: false, motivo: 'invalida' }
}

export function readNotchOutput(line: string): NotchReading<NotchOutput> {
  const e = envelope(line)
  if (!e.ok) return e
  const m = e.mensagem
  const validate = (() => {
    switch (m.tipo) {
      case 'pronto':
        return (
          fieldOnly(m, ['v', 'tipo', 'versoes']) &&
          Array.isArray(m.versoes) &&
          m.versoes.length > 0 &&
          m.versoes.length <= 8 &&
          m.versoes.every((x) => isInteger(x, 1000))
        )
      case 'permitir':
      case 'recusar':
        return fieldOnly(m, ['v', 'tipo', 'id', 'versao']) && isId(m.id) && isVersion(m.versao)
      case 'abrir':
        return fieldOnly(m, ['v', 'tipo', 'id']) && (m.id === null || isId(m.id))
      case 'responder':
        return (
          fieldOnly(m, ['v', 'tipo', 'id', 'opcao']) &&
          isId(m.id) &&
          isInteger(m.opcao, NOTCH_LIMITS.opcoes - 1)
        )
      case 'falar':
        return (
          fieldOnly(m, ['v', 'tipo', 'n', 'texto']) &&
          isInteger(m.n, NOTCH_LIMITS.n) &&
          (m.n as number) > 0 &&
          isText(m.texto, NOTCH_LIMITS.falar)
        )
      case 'gravar':
        return (
          fieldOnly(m, ['v', 'tipo', 'id', 'entrar']) &&
          'id' in m &&
          (m.id === null || isId(m.id)) &&
          typeof m.entrar === 'boolean'
        )
      case 'terminar':
      case 'abrirReuniao':
      case 'esconder':
        return fieldOnly(m, ['v', 'tipo'])
      case 'dispensar':
        return fieldOnly(m, ['v', 'tipo', 'id']) && isId(m.id)
      case 'microfone':
        return (
          fieldOnly(m, ['v', 'tipo', 'emUso', 'apps']) &&
          typeof m.emUso === 'boolean' &&
          (m.apps === undefined ||
            (Array.isArray(m.apps) && m.apps.length <= 8 && m.apps.every(isAppInMicrophone)))
        )
      case 'ignorar':
        return fieldOnly(m, ['v', 'tipo', 'id']) && isId(m.id)
      case 'erro':
        return (
          fieldOnly(m, ['v', 'tipo', 'motivo', 'recebida']) &&
          (m.motivo === 'versao_desconhecida' || m.motivo === 'invalida' || m.motivo === 'longa') &&
          (m.recebida === undefined || (typeof m.recebida === 'number' && Number.isInteger(m.recebida)))
        )
      default:
        return false
    }
  })()
  return validate ? { ok: true, mensagem: m as unknown as NotchOutput } : { ok: false, motivo: 'invalida' }
}

export function writeNotch(m: NotchInput | NotchOutput): string {
  const { v, tipo, ...resto } = m
  return `${JSON.stringify({ v, tipo, ...resto })}\n`
}

const APP_NOTCH_ONLY = /^(cofre_|rodar_comando$)/

export function approveOnlyInApp(app: {
  risco: Risk
  irreversivel?: boolean
  ferramenta: string
}): boolean {
  return app.risco === 'high' || Boolean(app.irreversivel) || APP_NOTCH_ONLY.test(app.ferramenta)
}
