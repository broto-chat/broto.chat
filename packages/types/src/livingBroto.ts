import type { AgentState } from './agent'
import type { BROTO_EXPRESSIONS } from './appearance'
import { withTexts } from './lazyTexts'
import type { NotchReaction } from './notch'

type BrotoExpression = (typeof BROTO_EXPRESSIONS)[number]

export type LivingState = 'request' | 'error' | 'finished' | 'working' | 'idle' | 'sleeping'

export const LIVING_STATES: readonly LivingState[] = [
  'request',
  'error',
  'working',
  'finished',
  'idle',
  'sleeping',
]

export interface LivingGesture {
  entrada: string | null
  entradaPequena?: string
  enquanto: string | null
  expressao: BrotoExpression
  expressaoPequena?: BrotoExpression
}

export const LIVING_GESTURES = {
  request: { entrada: 'percebe-alerta', enquanto: 'espera-resposta', expressao: 'attentif' },
  error: { entrada: 'murcha', enquanto: null, expressao: 'triste' },
  finished: {
    entrada: 'orgulhoso',
    entradaPequena: 'concorda',
    enquanto: null,
    expressao: 'fier',
    expressaoPequena: 'heureux',
  },
  working: { entrada: 'pensa-rapido', enquanto: 'carregando', expressao: 'curieux' },
  idle: { entrada: null, enquanto: null, expressao: 'neutre' },
  sleeping: { entrada: 'boceja', enquanto: 'cochila', expressao: 'somnolent' },
} as const satisfies Record<LivingState, LivingGesture>

const gestureOf = (state: LivingState): LivingGesture => LIVING_GESTURES[state]

export const LIVING_STATE_NAME: Record<LivingState, string> = withTexts(
  {},
  {
    request: 'appearance.living.request',
    error: 'appearance.living.error',
    finished: 'appearance.living.finished',
    working: 'appearance.living.working',
    idle: 'appearance.living.idle',
    sleeping: 'appearance.living.sleeping',
  },
)

export const SLEEP_AFTER_MS = 10 * 60 * 1000

export const BIG_DELIVERY_STEPS = 8

export function mapGestures(): string[] {
  const ids = new Set<string>()
  for (const g of LIVING_STATES.map(gestureOf))
    for (const id of [g.entrada, g.entradaPequena, g.enquanto]) if (id) ids.add(id)
  return [...ids]
}

export function entryGesture(state: LivingState, op: { pequena?: boolean } = {}): string | null {
  const g = gestureOf(state)
  return (op.pequena && g.entradaPequena) || g.entrada
}

export function stateExpression(state: LivingState, op: { pequena?: boolean } = {}): BrotoExpression {
  const g = gestureOf(state)
  return (op.pequena && g.expressaoPequena) || g.expressao
}

export function livingState(e: { estado: AgentState; pedeOk?: boolean; paradoHaMs?: number }): LivingState {
  const active: LivingState[] = []
  if (e.pedeOk || e.estado === 'waiting') active.push('request')
  if (e.estado === 'failed') active.push('error')
  if (e.estado === 'thinking' || e.estado === 'working') active.push('working')
  if (e.estado === 'replied') active.push('finished')
  if (e.estado === 'sleeping' || (e.estado === 'idle' && (e.paradoHaMs ?? 0) >= SLEEP_AFTER_MS))
    active.push('sleeping')
  else if (e.estado === 'idle') active.push('idle')
  return topState(active)
}

export function topState(active: readonly LivingState[]): LivingState {
  return LIVING_STATES.find((e) => active.includes(e)) ?? 'idle'
}

export const interrupts = (state: LivingState) => state === 'request'

export const brotoLabel = (name: string, state: LivingState) => `${name}, ${LIVING_STATE_NAME[state]}`

export const NOTCH_NOTICE_GESTURE: Record<NotchReaction, string> = {
  pedido: LIVING_GESTURES.request.entrada,
  entrega: LIVING_GESTURES.finished.entrada,
  falha: LIVING_GESTURES.error.entrada,
}
