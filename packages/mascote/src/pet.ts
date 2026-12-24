import { engineSample } from './board.hot'
import { BY_ACCESSORY_ID } from './engine/accessories'
import { STATE_BY_ID, type StateId } from './engine/actions'
import { type Board, Engine, type Look } from './engine/engine'
import { EXPRESSION_BY_ID } from './engine/expressions'
import { BY_REACTION_ID } from './engine/reactions'
import { pointerTarget, stoppedLook } from './look'

const ACTION_DURATION_S: Partial<Record<StateId, number>> = {
  piscadinha: 1.4,
  notificacao: 1.8,
  alerta: 1.8,
  respondeu: 2.2,
  swirl: 1.6,
}

export function seedOf(v: string | number | null | undefined): number {
  if (v === null || v === undefined || v === '') return 0
  const n = Number(v)
  if (Number.isFinite(n)) return n
  const s = String(v)
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0) % 100000 || 1
}

const AFFECTION_WINDOW_S = 1.6
const WALKED_SIDES_FOR_AFFECTION = 4
const CONSECUTIVE_TOUCH_WINDOW_S = 2.5

export interface PetOptions {
  estado?: string
  expressao?: string
  acessorio?: string
  semente?: string | number
  olhar?: string
}

export function touchReaction(times: number): string {
  return times >= 9
    ? 'colere'
    : times >= 6
      ? 'hilare'
      : times === 4
        ? 'piscadinha'
        : times >= 3
          ? 'excite'
          : 'heureux'
}

export class Pet {
  private motor: Engine
  private pedido: StateId = 'idle'
  private base = 'neutre'
  private emCima = false
  private olhar: Look | null = null
  private olharDoDedo: Look | null = null
  private carinho = { dist: 0, desde: 0, x: Number.NaN }
  private trocaTemporaria: { estado?: StateId; expressao?: string; ate: number } | null = null
  private toques: number[] = []
  private forcaDoPuloPendente = 0

  constructor(o: PetOptions = {}) {
    this.motor = new Engine('idle', null)
    this.configure(o, 0)
  }

  configure(o: PetOptions, t: number) {
    if (o.estado !== undefined)
      this.pedido = STATE_BY_ID.has(o.estado as StateId) ? (o.estado as StateId) : 'idle'
    if (o.expressao !== undefined) this.base = EXPRESSION_BY_ID.has(o.expressao) ? o.expressao : 'neutre'
    if (o.acessorio !== undefined) {
      const id = BY_ACCESSORY_ID.has(o.acessorio) ? o.acessorio : 'nenhum'
      if (id !== this.motor.acessorio) this.motor.setAccessory(id)
    }
    if (o.semente !== undefined) this.motor.setSeed(seedOf(o.semente))
    if (o.olhar !== undefined) this.olhar = stoppedLook(o.olhar)
    this.apply(t)
  }

  inUpOf(yes: boolean, t: number) {
    this.emCima = yes
    if (!yes) this.olharDoDedo = null
    this.carinho = { dist: 0, desde: t, x: Number.NaN }
    this.apply(t)
  }

  point(nx: number, ny: number) {
    this.olharDoDedo = pointerTarget(nx, ny)
  }

  drag(x: number, side: number, t: number): boolean {
    if (!this.emCima) return false
    if (t - this.carinho.desde > AFFECTION_WINDOW_S) this.carinho = { dist: 0, desde: t, x }
    this.carinho.dist += Number.isNaN(this.carinho.x) ? 0 : Math.abs(x - this.carinho.x)
    this.carinho.x = x
    if (this.carinho.dist <= Math.max(side, 1) * WALKED_SIDES_FOR_AFFECTION || this.motor.reactionIn(t))
      return false
    this.carinho = { dist: 0, desde: t, x }
    this.react('heureux', t, 2)
    return true
  }

  react(id: string, t: number, seconds?: number): boolean {
    if (BY_REACTION_ID.has(id)) return this.motor.react(id, t)
    const isAction = STATE_BY_ID.has(id as StateId)
    if (!isAction && !EXPRESSION_BY_ID.has(id)) return false
    const duration = seconds ?? (isAction ? (ACTION_DURATION_S[id as StateId] ?? 1.8) : 1.6)
    this.trocaTemporaria = {
      ...(isAction ? { estado: id as StateId } : { expressao: id }),
      ate: t + duration,
    }
    this.forcaDoPuloPendente = isAction ? 1 : 0.7
    this.apply(t)
    return true
  }

  touch(t: number): { vezes: number; reacao: string } {
    this.toques = [...this.toques.filter((x) => t - x < CONSECUTIVE_TOUCH_WINDOW_S), t]
    const times = this.toques.length
    const reaction = touchReaction(times)
    this.react(reaction, t)
    return { vezes: times, reacao: reaction }
  }

  hop(): number {
    const p = this.forcaDoPuloPendente
    this.forcaDoPuloPendente = 0
    return p
  }

  private apply(t: number) {
    if (this.trocaTemporaria && this.trocaTemporaria.ate <= t) this.trocaTemporaria = null
    const state = this.trocaTemporaria?.estado ?? this.pedido
    if (this.motor.state !== state) this.motor.setState(state, t)
    const expression =
      this.trocaTemporaria?.expressao ?? (this.emCima && this.base === 'neutre' ? 'attentif' : this.base)
    this.motor.setExpression(EXPRESSION_BY_ID.get(expression) ?? null, t)
  }

  sample(t: number): Board {
    if (this.trocaTemporaria && this.trocaTemporaria.ate <= t) this.apply(t)
    return engineSample(this.motor, this.olharDoDedo ?? this.olhar, t)
  }
}
