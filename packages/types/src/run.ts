import type { Id } from './id'
import type { Provider } from './providers'
import { englishText } from './renamedValues'
import type { Step } from './step'

export const RUN_STATES = ['queued', 'running', 'waiting', 'ready', 'failed', 'stopped'] as const

export type RunState = (typeof RUN_STATES)[number]

const isRunState = (v: string): v is RunState => (RUN_STATES as readonly string[]).includes(v)

export function runStatesFilter(query: string | undefined): RunState[] | undefined {
  if (!query) return undefined
  const states = [...new Set(query.split(',').map((v) => englishText('runs.state', v.trim())))]
  return states.filter(isRunState)
}

export interface AccountFailure {
  codigo: string
  provedor?: string | undefined
  voltaEm?: number | undefined
}

export interface Run {
  id: Id
  workspaceId: Id
  agenteId: Id
  conversaId: Id | null
  threadId: Id | null
  tarefaId: Id | null
  rotinaId: Id | null
  pessoaId: Id | null
  pedido: string
  titulo: string
  estado: RunState
  passos: Step[]
  tokensEntrada: number
  tokensSaida: number
  erro: string | null
  accountFailure?: AccountFailure
  delegacaoId: Id | null
  tentativas: number
  tentarEm: number | null
  reservada?: boolean
  provedor: Provider | null
  modelo: string | null
  contaId: Id | null
  segundoPlano?: boolean
  outsideOrigin?: boolean
  criadoEm: number
  atualizadoEm: number
}

export const canAskAgain = (
  e: Pick<Run, 'pessoaId' | 'rotinaId' | 'tarefaId' | 'delegacaoId' | 'outsideOrigin' | 'segundoPlano'>,
) =>
  Boolean(e.pessoaId) && !e.rotinaId && !e.tarefaId && !e.delegacaoId && !e.outsideOrigin && !e.segundoPlano

export type EventType = 'message' | 'webhook' | 'routine' | 'task' | 'continue' | 'redo'

export type InputEventState = 'pending' | 'processing' | 'done' | 'failed' | 'discarded'

export interface InputEventRecord {
  id: Id
  workspaceId: Id
  agenteId: Id
  tipo: EventType
  chave: string | null
  conversaId: Id | null
  threadId: Id | null
  pessoaId: Id | null
  tarefaId: Id | null
  rotinaId: Id | null
  texto: string
  titulo: string
  estado: InputEventState
  execucaoId: Id | null
  outsideOrigin?: boolean
  prontoEm: number
  criadoEm: number
}

export type DelegationState =
  'sent' | 'working' | 'needs_info' | 'completed' | 'failed' | 'expired' | 'canceled'

export const OPEN_DELEGATION: DelegationState[] = ['sent', 'working', 'needs_info']

export interface Delegation {
  id: Id
  workspaceId: Id
  deAgenteId: Id
  paraAgenteId: Id
  origemExecucaoId: Id
  chamadaId: string
  execucaoId: Id | null
  conversaId: Id | null
  pedido: string
  contexto: string
  espera: boolean
  estado: DelegationState
  resultado: string
  erro: string | null
  profundidade: number
  cadeia: Id[]
  prazoEm: number
  criadoEm: number
  atualizadoEm: number
}

export type Risk = 'low' | 'medium' | 'high'

export interface Approval {
  id: Id
  versao?: string
  workspaceId: Id
  execucaoId: Id
  agenteId: Id
  conversaId: Id | null
  ferramenta: string
  argumentos: Record<string, unknown>
  titulo: string
  resumo: string
  risco: Risk
  motivo: string
  liberavel: boolean
  reservada?: boolean
  irreversivel?: boolean
  estado: 'pending' | 'approved' | 'declined' | 'expired'
  decididaPor: Id | null
  decididaEm: number | null
  decididaOnde?: DecisionPlace | null
  decididaMetodo?: DecisionMethod | null
  segurouMs?: number | null
  expiradaEm?: number | null
  resposta?: string | null
  criadoEm: number
}

export type DecisionPlace = 'conversation' | 'inbox' | 'phone' | 'notch' | 'telegram'

export type DecisionMethod = 'tap' | 'hold' | 'hold_keyboard' | 'two_step'

export const HOLD_MIN_MS = 1000
