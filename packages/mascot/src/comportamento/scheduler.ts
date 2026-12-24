import { LIVING_GESTURES } from '@broto/types'
import { reducedDefaultMovement, visibleDefaultTab } from './environment'
import { intervalMs, reactionDuration, type Temperament, temperamentDraw } from './temperament'

export interface BrotoState {
  congelado: boolean
  foraDaTela: boolean
  tamanho: number
  ocupado: boolean
  dormindo?: boolean
  esperando?: boolean
  reacaoEventoEm: number
}

export interface ScheduledTarget {
  temperamento: () => Temperament
  estado: () => BrotoState
  gesto: (id: string) => void
}

export interface Clock {
  agora: () => number
  set: (f: () => void, ms: number) => unknown
  clear: (h: unknown) => void
}

export interface SchedulerOptions {
  relogio?: Clock
  aleatorio?: () => number
  movimentoReduzido?: () => boolean
  abaVisivel?: () => boolean
  hora?: () => number
  maxJuntos?: number
}

export const INITIAL_DELAY_MAX_MS = 6000
export const MAX_TOGETHER = 2
export const MIN_SIZE = 24
export const EVENT_WINDOW_MS = 4000
const RETRY_MS = 1500

const REAL_CLOCK: Clock = {
  agora: () => Date.now(),
  set: (f, ms) => setTimeout(f, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
}

const SLEEP_GESTURES = new Set(['boceja', 'cochila'])
const isNight = (hour: number) => hour >= 0 && hour < 6
export function hourFactor(hour: number, id: string): number {
  return isNight(hour) && SLEEP_GESTURES.has(id) ? 2.5 : 1
}

export function withHour(t: Temperament, hour: number): Temperament {
  const idle: Record<string, number> = { ...t.ociosas }
  for (const id of Object.keys(idle)) idle[id] = (idle[id] ?? 0) * hourFactor(hour, id)
  if (isNight(hour)) for (const id of SLEEP_GESTURES) idle[id] ??= 0.5
  return { ...t, ociosas: idle }
}

export const BUSY_GESTURE = LIVING_GESTURES.working.enquanto
export const WAITING_GESTURE = LIVING_GESTURES.request.enquanto
export const SLEEPING_GESTURE = LIVING_GESTURES.sleeping.enquanto
export const BUSY_MIN_MS = 20000
export const BUSY_MAX_MS = 40000
export const SLEEPING_MS = 60000

export function reasonNotToReact(
  e: BrotoState,
  now: number,
  global: { movimentoReduzido: boolean; abaVisivel: boolean },
): string | null {
  if (global.movimentoReduzido) return 'movimento-reduzido'
  if (!global.abaVisivel) return 'aba-escondida'
  if (e.congelado) return 'congelado'
  if (e.foraDaTela) return 'fora-da-tela'
  if (e.tamanho < MIN_SIZE) return 'pequeno'
  if (now - e.reacaoEventoEm < EVENT_WINDOW_MS) return 'reacao-recente'
  return null
}

export function createScheduler(op: SchedulerOptions = {}) {
  const clock = op.relogio ?? REAL_CLOCK
  const random = op.aleatorio ?? Math.random
  const reducedMovement = op.movimentoReduzido ?? reducedDefaultMovement
  const visibleTab = op.abaVisivel ?? visibleDefaultTab
  const hour = op.hora ?? (() => new Date().getHours())
  const max = op.maxJuntos ?? MAX_TOGETHER

  const inGesture = new Set<symbol>()
  const records = new Map<symbol, { timer: unknown; ultimas: string[]; fim: unknown }>()

  function schedule(key: symbol, target: ScheduledTarget, ms: number) {
    const r = records.get(key)
    if (!r) return
    r.timer = clock.set(() => fire(key, target), ms)
  }

  function interval(target: ScheduledTarget) {
    const e = target.estado()
    if (e.ocupado || e.esperando) return BUSY_MIN_MS + random() * (BUSY_MAX_MS - BUSY_MIN_MS)
    if (e.dormindo) return SLEEPING_MS * (1 + random())
    return Math.max(1000, intervalMs(target.temperamento(), random))
  }

  function fire(key: symbol, target: ScheduledTarget) {
    const r = records.get(key)
    if (!r) return
    const reason = reasonNotToReact(target.estado(), clock.agora(), {
      movimentoReduzido: reducedMovement(),
      abaVisivel: visibleTab(),
    })
    if (reason) return schedule(key, target, RETRY_MS + random() * 1000)
    if (inGesture.size >= max) return schedule(key, target, 1000 + random() * 2000)
    const e = target.estado()
    const t = withHour(target.temperamento(), hour())
    const id = e.esperando
      ? WAITING_GESTURE
      : e.dormindo
        ? SLEEPING_GESTURE
        : e.ocupado
          ? BUSY_GESTURE
          : temperamentDraw(t, r.ultimas, random)
    r.ultimas = [...r.ultimas, id].slice(-2)
    const duration = reactionDuration(id)
    inGesture.add(key)
    target.gesto(id)
    r.fim = clock.set(() => inGesture.delete(key), duration)
    schedule(key, target, duration + interval(target))
  }

  return {
    registra(target: ScheduledTarget): () => void {
      const key = Symbol('broto')
      records.set(key, { timer: undefined, ultimas: [], fim: undefined })
      schedule(key, target, random() * INITIAL_DELAY_MAX_MS)
      return () => {
        const r = records.get(key)
        if (!r) return
        clock.clear(r.timer)
        clock.clear(r.fim)
        inGesture.delete(key)
        records.delete(key)
      }
    },
    juntos: () => inGesture.size,
    tamanho: () => records.size,
  }
}

export type Scheduler = ReturnType<typeof createScheduler>
