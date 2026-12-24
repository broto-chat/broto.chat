/**
 * Broto actions: what it does to show where the agent stands.
 *
 * Each action is a function of local time (seconds since it started) and of the
 * chosen expression. It returns only what changes: body, gaze, eye shape,
 * blinks and marks. What it does not say comes from rest, and the engine handles the
 * transition between one action and another.
 */
import { clamp, curves, frac, R, TAU } from './base'
import type { Expression } from './expressions'
import { REST_BODY, type PoseBody } from './shape'
import { orbitArc, star, exclamation, drop, ze, type Mark } from './marks'
import { pair, type EyePair } from './eyes'
import { CLOSED, breathe } from './vida'

export type StateId =
  | 'idle'
  | 'trabalhando'
  | 'pensando'
  | 'esperando'
  | 'notificacao'
  | 'alerta'
  | 'respondeu'
  | 'falhou'
  | 'conectando'
  | 'dormindo'
  | 'piscadinha'
  /** entry of the settings screen: stays out of the sequence */
  | 'swirl'

export interface PoseAction {
  corpo?: Partial<PoseBody>
  /** gaze offset, in radians; absent = the expression's */
  olhar?: { guinada: number; arfagem: number }
  /** eye shape; absent = the expression's */
  olhos?: EyePair
  /** opening of each eye, 1 open; multiplies the automatic blink */
  abertura?: [number, number]
  /** does the automatic blink apply in this action? */
  pisca?: boolean
  /** weight of the idle saccades, 0 to 1 */
  vagueia?: number
  atras?: Mark[]
  frente?: Mark[]
}

export interface StateDef {
  id: StateId
  /** how long the action lasts when the full sequence plays */
  duration: number
  /** minimum duration of a block of this action on the timeline */
  minDuration?: number
  /** duration of the entry transition, in seconds */
  morph: number
  /** the face and the chosen expression, and the gaze may follow the pointer */
  baseFace: boolean
  pose(t: number, expression: Expression, wearingHat?: boolean): PoseAction
}

const arc = curves.arco
const output = curves.saida
const smooth = curves.suave

/** Breathing added to body adjustments. */
function body(t: number, period: number, amplitude: number, extra: Partial<PoseBody> = {}): Partial<PoseBody> {
  const b = breathe(t, period, amplitude)
  return {
    ...extra,
    sx: b.sx * (extra.sx ?? 1),
    sy: b.sy * (extra.sy ?? 1),
    y: b.y + (extra.y ?? 0)
  }
}

/** Jump with anticipation and landing: height and deformation at an instant. */
function hop(t: number, start: number, duration: number, height: number) {
  const q = (t - start) / duration
  const prepare = t < start && t > start - 0.08 ? arc((t - start + 0.08) / 0.16) : 0
  const on_air = q >= 0 && q <= 1 ? arc(q) : 0
  const land = q > 0.85 && q < 1.25 ? arc((q - 0.85) / 0.4) : 0
  return {
    y: -height * on_air,
    sy: 1 + 0.05 * on_air - 0.07 * land - 0.05 * prepare,
    sx: 1 - 0.03 * on_air + 0.05 * land + 0.04 * prepare
  }
}

type Bubble = [x: number, y: number, r: number]

const BUBBLES: Bubble[] = [
  [0.62, -0.98, 0.045],
  [0.82, -1.18, 0.065],
  [1.07, -1.36, 0.09]
]

const BUBBLES_WITH_HAT: Bubble[] = [
  [1.5, -1.18, 0.045],
  [1.35, -1.28, 0.065],
  [1.43, -1.46, 0.09]
]

export const STATES: StateDef[] = [
  {
    id: 'idle',
    duration: 2.4,
    morph: 0.45,
    baseFace: true,
    pose: (t, e) => {
      const smallHop = e.saltita * Math.abs(Math.sin(t * Math.PI * 2.2))
      const shake = e.treme ? Math.sin(t * 61) * e.treme + Math.sin(t * 43) * e.treme * 0.6 : 0
      return {
        corpo: body(t, 3.4, 0.013, {
          x: shake,
          y: (e.corpo.y ?? 0) - smallHop,
          sx: e.corpo.sx ?? 1,
          sy: e.corpo.sy ?? 1,
          rot: e.corpo.rot ?? 0
        }),
        vagueia: 1
      }
    }
  },

  {
    // reading and writing: eyes sweep from side to side, rings leave the body
    id: 'trabalhando',
    duration: 3,
    morph: 0.45,
    baseFace: false,
    pose: (t) => {
      const rings: Mark[] = [0, 1, 2].map((k) => {
        const p = frac(t / 1.6 + k / 3)
        return {
          k: 'anel',
          cx: 0,
          cy: 0,
          r: R * (1.02 + 0.5 * p),
          w: 0.8 + 4 * (1 - p),
          a: 0.42 * (1 - p) ** 1.6 * clamp(p * 8),
          cor: 'corpo'
        }
      })
      return {
        corpo: body(t, 1.7, 0.02, { y: -0.012 * Math.abs(Math.sin(t * Math.PI * 2.2)) }),
        olhar: { guinada: Math.sin(t * 1.4) * 0.2, arfagem: 0.1 },
        olhos: pair({ palpebra: 0.14, palpebraAng: 4 }),
        pisca: true,
        atras: rings
      }
    }
  },

  {
    // looking up and sideways, with thought bubbles
    id: 'pensando',
    duration: 3,
    morph: 0.5,
    baseFace: false,
    pose: (t, _expression, wearingHat) => {
      const enter = output(clamp(t / 0.4))
      const bubbles: Mark[] = (wearingHat ? BUBBLES_WITH_HAT : BUBBLES).map(([x, y, r], k) => {
        const pulse = arc(clamp(frac(t / 1.3 - k * 0.2) * 1.6))
        return { k: 'ponto', cx: x * R, cy: y * R, r: r * R * (0.85 + 0.15 * pulse) * enter, a: (0.35 + 0.65 * pulse) * enter, cor: 'corpo' }
      })
      return {
        corpo: body(t, 3, 0.012, { rot: 5 + Math.sin(t * 1.2) * 1.5 }),
        olhar: { guinada: 0.26 + Math.sin(t * 0.8) * 0.05, arfagem: -0.24 },
        olhos: pair({ palpebra: 0.1, palpebraAng: -6 }, {}, { tamanho: 1.05 }),
        pisca: true,
        frente: bubbles
      }
    }
  },

  {
    // waiting for its turn: looks slowly from side to side, and the gaze shows the turn
    id: 'esperando',
    duration: 3,
    morph: 0.45,
    baseFace: false,
    pose: (t) => {
      const side = Math.sin(t * 1.25)
      const points: Mark[] = [-1, 0, 1].map((i, k) => {
        const rise = arc(clamp(frac(t / 1.05 - k * 0.16) * 2.2))
        return { k: 'ponto', cx: i * 0.16 * R, cy: -1.3 * R - rise * 0.08 * R, r: 0.045 * R, a: 0.4 + 0.6 * rise, cor: 'corpo' }
      })
      return {
        corpo: body(t, 3.2, 0.014, { rot: -side * 3, x: side * 0.02 }),
        olhar: { guinada: side * 0.45, arfagem: 0.02 },
        pisca: true,
        frente: points
      }
    }
  },

  {
    // something arrived: jumps, the pill bursts on the shoulder and it looks at it
    id: 'notificacao',
    duration: 2.6,
    minDuration: 1.2,
    morph: 0.35,
    baseFace: false,
    pose: (t) => {
      const p = hop(t, 0, 0.42, 0.1)
      const q = clamp((t - 0.12) / 0.45)
      const radius = 0.15 * R * (1 + 0.28 * Math.sin(q * Math.PI) * (1 - q)) * output(clamp(q * 3))
      const angle = (-42 * Math.PI) / 180
      const glance = smooth(clamp((t - 0.15) / 0.2)) * (1 - smooth(clamp((t - 1.5) / 0.4)))
      return {
        corpo: body(t, 3, 0.012, p),
        olhar: { guinada: 0.3 * glance, arfagem: -0.22 * glance },
        olhos: pair({ tamanho: 1.05 }),
        pisca: true,
        frente: [{ k: 'ponto', cx: Math.cos(angle) * R, cy: Math.sin(angle) * R, r: radius, a: 1, cor: 'aviso', borda: true }]
      }
    }
  },

  {
    // fright: gives a jolt, widens its eyes and trembles, with a "!" jumping
    id: 'alerta',
    duration: 2.2,
    minDuration: 1,
    morph: 0.25,
    baseFace: false,
    pose: (t) => {
      const damp = Math.exp(-t * 2.4)
      const s = output(clamp(t / 0.18)) * (1 + 0.2 * arc(clamp(t / 0.3)))
      const flash = clamp(t / 0.6)
      return {
        corpo: body(t, 2, 0.014, {
          y: -0.06 * arc(clamp(t / 0.24)),
          sy: 1 + 0.08 * Math.exp(-t * 6) * Math.cos(t * 18),
          sx: 1 - 0.05 * Math.exp(-t * 6) * Math.cos(t * 18),
          x: Math.sin(t * 42) * 0.022 * damp
        }),
        olhar: { guinada: 0, arfagem: -0.05 },
        olhos: pair({ w: 0.34, h: 0.72, tamanho: 1.12 }),
        pisca: t > 0.6,
        atras: [{ k: 'anel', cx: 0, cy: 0, r: R * (1.02 + 0.45 * flash), w: 3 * (1 - flash) + 0.5, a: 0.5 * (1 - flash), cor: 'alerta' }],
        frente: exclamation(0.95 * R, -1.05 * R, 0.34 * R * s, 1, 8 + Math.sin(t * 30) * 8 * damp)
      }
    }
  },

  {
    // delivered: jumps happily with arched eyes, and stars burst around
    id: 'respondeu',
    duration: 2.2,
    minDuration: 1,
    morph: 0.3,
    baseFace: false,
    pose: (t) => {
      const a = hop(t, 0.05, 0.45, 0.12)
      const b = hop(t, 0.62, 0.3, 0.04)
      const stars = [
        [-1.12, -0.62, -20],
        [1.18, -0.78, 15],
        [-0.82, -1.12, 40],
        [0.9, -1.22, -35]
      ].map(([x, y, g], k) => {
        const p = clamp((frac(t / 1.8) * 1.8 - k * 0.08) / 0.7)
        return star(x! * R, y! * R, 0.12 * R * arc(p), 1, g! + p * 90)
      })
      return {
        corpo: body(t, 2.6, 0.012, { y: a.y + b.y, sy: a.sy * b.sy, sx: a.sx * b.sx }),
        olhar: { guinada: 0, arfagem: -0.08 },
        olhos: pair({ w: 0.33, sorriso: 0.55 }),
        pisca: false,
        frente: stars
      }
    }
  },

  {
    // failed: wilts, sways and sweats cold
    id: 'falhou',
    duration: 2.6,
    minDuration: 1.2,
    morph: 0.5,
    baseFace: false,
    pose: (t) => {
      const p = frac(t / 1.8)
      return {
        corpo: body(t, 3.8, 0.01, {
          sy: 0.93,
          sx: 1.05,
          y: 0.04,
          rot: -4 + Math.sin(t * 9) * 5 * Math.exp(-t * 2.5)
        }),
        olhar: { guinada: -0.06, arfagem: 0.18 },
        olhos: pair({ palpebra: 0.26, palpebraAng: -20, tamanho: 0.95 }),
        pisca: true,
        frente: [drop(-0.72 * R, -0.72 * R + p * 0.35 * R, 0.14 * R, arc(p) * 0.9)]
      }
    }
  },

  {
    // calling another app: two arcs orbit and the eyes follow the tip
    id: 'conectando',
    duration: 3,
    morph: 0.45,
    baseFace: false,
    pose: (t) => {
      const enter = output(clamp(t / 0.5))
      const head = t * TAU * 0.85
      const orbit = { rx: 1.38 * enter, ry: 0.42 * enter, inclina: -14 }
      const blue = orbitArc(orbit, head, 1.6, 0.07, 'corpo')
      const lilac = orbitArc(orbit, head + Math.PI, 1.6, 0.07, 'lilas')
      return {
        corpo: body(t, 2.4, 0.014, { giroPetala: t * 24 }),
        olhar: { guinada: Math.cos(head) * 0.32 * enter, arfagem: Math.sin(head) * 0.1 - 0.04 },
        olhos: pair({ tamanho: 1.02 }),
        pisca: true,
        atras: [...blue.atras, ...lilac.atras],
        frente: [...blue.frente, ...lilac.frente]
      }
    }
  },

  {
    // sleeping: eyes closed, deep breathing and a "Z" rising
    id: 'dormindo',
    duration: 3.5,
    minDuration: 1.5,
    morph: 0.6,
    baseFace: false,
    pose: (t) => {
      const zs = [0, 1, 2].map((k) => {
        const p = frac(t / 2.6 - k / 3)
        return ze(
          0.72 * R + p * 0.38 * R + Math.sin(p * 5) * 0.04 * R,
          -0.82 * R - p * 0.6 * R,
          (0.13 + 0.11 * p) * R,
          arc(p) * 0.9
        )
      })
      return {
        corpo: body(t, 4.6, 0.035, { y: 0.035, rot: -4 + Math.sin(t * 0.7) }),
        olhar: { guinada: 0, arfagem: 0.12 },
        olhos: pair({ sorriso: 0.12 }),
        abertura: [CLOSED, CLOSED],
        pisca: false,
        frente: zs
      }
    }
  },

  {
    // little wink: closes the right eye, tilts the body and gives off a sparkle
    id: 'piscadinha',
    duration: 2,
    minDuration: 1.1,
    morph: 0.35,
    baseFace: false,
    pose: (t) => {
      const close = output(clamp((t - 0.22) / 0.12)) * (1 - output(clamp((t - 0.9) / 0.16)))
      const tilt = smooth(clamp(t / 0.3)) * (1 - smooth(clamp((t - 1.3) / 0.5)))
      const p = hop(t, 0.2, 0.3, 0.03)
      const glow = clamp((t - 0.3) / 0.6)
      return {
        corpo: body(t, 3, 0.012, { rot: 6 * tilt, y: p.y, sy: p.sy, sx: p.sx }),
        olhar: { guinada: 0.05, arfagem: -0.04 },
        olhos: pair({}, {}, { sorriso: 0.4 }),
        abertura: [1, 1 - (1 - CLOSED) * close],
        pisca: false,
        frente: [star(0.62 * R, -0.62 * R, 0.1 * R * arc(glow), 1, glow * 60)]
      }
    }
  },

  {
    // settings screen entry: one full turn that slows down
    id: 'swirl',
    duration: 1,
    morph: 0.2,
    baseFace: true,
    pose: (t) => {
      const p = output(clamp(t / 0.9))
      return {
        corpo: { rot: 360 * (1 - p), sx: 0.86 + 0.14 * p, sy: 0.86 + 0.14 * p },
        vagueia: p
      }
    }
  }
]

export const STATE_BY_ID = new Map<StateId, StateDef>(STATES.map((s) => [s.id, s]))

/** The instant of each action that best sums it up in a still image. */
export const POSES: Record<StateId, number> = {
  idle: 1,
  trabalhando: 1.2,
  pensando: 1.1,
  esperando: 1,
  notificacao: 0.9,
  alerta: 0.6,
  respondeu: 0.25,
  falhou: 0.9,
  conectando: 1.1,
  dormindo: 1.2,
  piscadinha: 0.5,
  swirl: 0.5
}

/** The full sequence, in the order the page plays it. */
export const SEQUENCE: StateId[] = [
  'idle',
  'trabalhando',
  'pensando',
  'esperando',
  'notificacao',
  'alerta',
  'respondeu',
  'falhou',
  'conectando',
  'dormindo',
  'piscadinha'
]

export const BASE_BODY = REST_BODY
