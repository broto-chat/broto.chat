/**
 * Broto reactions: short gestures (1 to 4 s) that play on top of whatever it is
 * doing and return to rest on their own. They give each Broto on the
 * platform a life of its own: looking around, turning the body, watching the horizon,
 * following the pointer for a while, reacting to whoever types in its chat.
 *
 * A reaction is not an action: it does not change the state. The engine blends its pose
 * with the current action's pose through an envelope (soft in and out), so a reaction can
 * start and end at any moment without a jump.
 *
 * A reaction's body is an ADJUSTMENT (adds to x, y, rot and giroPetala; multiplies sx,
 * sy and petala): breathing and the expression's manner keep going underneath. The gaze
 * is absolute (radians, the same as the expression). The eyes are adjustments on top
 * of the current eyes.
 */
import { clamp, curves, R, TAU } from './base'
import type { PoseBody } from './shape'
import { star, exclamation, drop, ze, type Mark } from './marks'
import type { EyeShape } from './eyes'
import { CLOSED } from './vida'

export type ReactionGroup = 'olhar' | 'corpo' | 'ponteiro' | 'plataforma' | 'emocao'

export const REACTION_GROUPS: { id: ReactionGroup; nome: string; descricao: string }[] = [
  { id: 'olhar', nome: 'Look', descricao: 'looks around without moving' },
  { id: 'corpo', nome: 'Body', descricao: 'turns, stretches, jumps, dozes' },
  { id: 'ponteiro', nome: 'Pointer', descricao: 'reacts to the mouse; the ones that follow need the pointer' },
  { id: 'plataforma', nome: 'Platform', descricao: 'reacts to what happens in the chat and on screen' },
  { id: 'emocao', nome: 'Emotion', descricao: 'quick feeling, without changing the expression' }
]

/** Body adjustment: adds to x, y (fraction of R), rot and giroPetala (degrees); multiplies sx, sy and petala. */
export type BodyAdjustment = Partial<Pick<PoseBody, 'x' | 'y' | 'rot' | 'giroPetala' | 'sx' | 'sy' | 'petala'>>

export interface PoseReaction {
  corpo?: BodyAdjustment
  /** where to look, in radians; absent = the action's gaze */
  olhar?: { guinada: number; arfagem: number }
  /** shape adjustments on top of the current eyes: [left, right] */
  olhos?: [Partial<EyeShape>, Partial<EyeShape>]
  /** opening of each eye, 1 is open */
  abertura?: [number, number]
  /** does the automatic blink continue? (default: yes) */
  pisca?: boolean
  atras?: Mark[]
  frente?: Mark[]
}

export interface DefReaction {
  id: string
  nome: string
  grupo: ReactionGroup
  /** when to use: the trigger for whoever draws the reactions */
  quando: string
  /** total duration, in seconds */
  duracao: number
  /** the gaze follows the pointer during the reaction (whoever draws must send the aim) */
  segue?: boolean
  pose(t: number, wearingHat?: boolean): PoseReaction
}

const { suave, saida, arco } = curves

/** Rises from 0 to 1 between `a` and `b`. */
const rise = (t: number, a: number, b: number) => suave(clamp((t - a) / (b - a)))
/** Rises between a and b, stays at 1, falls between c and d. */
const window = (t: number, a: number, b: number, c: number, d: number) => rise(t, a, b) * (1 - rise(t, c, d))
/** Quick jump between fixations (like a saccade): almost a step, no sliding. */
const leap = (t: number, a: number) => saida(clamp((t - a) / 0.07))

/** Jump with anticipation and landing, as a body adjustment. */
function hop(t: number, start: number, duration: number, height: number): BodyAdjustment {
  const q = (t - start) / duration
  const prepare = t < start && t > start - 0.08 ? arco((t - start + 0.08) / 0.16) : 0
  const onAir = q >= 0 && q <= 1 ? arco(q) : 0
  const land = q > 0.85 && q < 1.25 ? arco((q - 0.85) / 0.4) : 0
  return {
    y: -height * onAir,
    sy: 1 + 0.05 * onAir - 0.07 * land - 0.05 * prepare,
    sx: 1 - 0.03 * onAir + 0.05 * land + 0.04 * prepare
  }
}

/** Adds two body adjustments. */
function merge(...settings: BodyAdjustment[]): BodyAdjustment {
  const out: BodyAdjustment = {}
  for (const a of settings)
    for (const [k, v] of Object.entries(a) as [keyof BodyAdjustment, number][]) {
      const multiply = k === 'sx' || k === 'sy' || k === 'petala'
      out[k] = multiply ? (out[k] ?? 1) * v : (out[k] ?? 0) + v
    }
  return out
}

const both = (f: Partial<EyeShape>): [Partial<EyeShape>, Partial<EyeShape>] => [f, f]
const look = (yaw: number, pitch: number) => ({ guinada: yaw, arfagem: pitch })
/** Closes both eyes in proportion `f` (0 open, 1 closed). */
const close = (f: number): [number, number] => [1 - (1 - CLOSED) * f, 1 - (1 - CLOSED) * f]
/** A quick blink centered on `c`. */
const blinkIn = (t: number, c: number) => arco(clamp((t - c + 0.09) / 0.18))

/** Looks to one side and back: the model for look-left and look-right. */
function lookFor(side: -1 | 1): (t: number) => PoseReaction {
  return (t) => {
    const j = window(t, 0.05, 0.3, 1.15, 1.5)
    return {
      corpo: { x: side * 0.02 * j, rot: side * 3 * j },
      olhar: look(side * 0.46 * j, 0.02 * j)
    }
  }
}

/** Turns the whole body to one side (the 3D turn comes from the gaze) and stays a little. */
function turnFor(side: -1 | 1): (t: number) => PoseReaction {
  return (t) => {
    const j = window(t, 0, 0.45, 1.8, 2.35)
    return {
      corpo: { x: side * 0.04 * j, rot: side * 2 * j },
      olhar: look(side * 0.6 * j, -0.03 * j)
    }
  }
}

const NOTICE_ANGLE = (-42 * Math.PI) / 180

export const REACTIONS: DefReaction[] = [
  /* ------------------------------------------------------------ olhar */
  {
    id: 'olha-esquerda',
    nome: 'Looks left',
    grupo: 'olhar',
    quando: 'something changed on the left side of the screen (list, menu)',
    duracao: 1.6,
    pose: lookFor(-1)
  },
  {
    id: 'olha-direita',
    nome: 'Looks right',
    grupo: 'olhar',
    quando: 'something changed on the right side of the screen',
    duracao: 1.6,
    pose: lookFor(1)
  },
  {
    id: 'olha-cima',
    nome: 'Looks up',
    grupo: 'olhar',
    quando: 'notification or bar at the top of the screen; idle',
    duracao: 1.8,
    pose: (t) => {
      const j = window(t, 0.05, 0.35, 1.25, 1.7)
      return { corpo: { sy: 1 + 0.02 * j, y: -0.01 * j }, olhar: look(0.05 * j, -0.38 * j) }
    }
  },
  {
    id: 'olha-baixo',
    nome: 'Looks down',
    grupo: 'olhar',
    quando: 'the message field gained focus; idle',
    duracao: 1.8,
    pose: (t) => {
      const j = window(t, 0.05, 0.35, 1.25, 1.7)
      return { corpo: { y: 0.01 * j }, olhar: look(0, 0.36 * j), olhos: both({ palpebra: 0.2 * j }) }
    }
  },
  {
    id: 'olha-horizonte',
    nome: 'Sees the horizon',
    grupo: 'olhar',
    quando: 'idle for a long time; agent waiting on something slow',
    duracao: 3.8,
    pose: (t) => {
      const j = window(t, 0.1, 0.9, 3, 3.7)
      return {
        corpo: { x: 0.03 * j, rot: 4 * j, sy: 1 + 0.015 * j },
        olhar: look(0.5 * j + Math.sin(t * 0.9) * 0.03 * j, -0.08 * j),
        olhos: both({ palpebra: 0.28 * j, palpebraAng: -4 * j })
      }
    }
  },
  {
    id: 'varre-sala',
    nome: 'Sweeps the room',
    grupo: 'olhar',
    quando: 'idle; just arrived on screen',
    duracao: 3.4,
    pose: (t) => {
      const j = window(t, 0, 0.3, 3, 3.4)
      const g = -0.48 + 0.96 * curves.vaivem(clamp((t - 0.3) / 2.7))
      return { corpo: { rot: g * 6 * j, x: g * 0.025 * j }, olhar: look(g * j, -0.05 * j) }
    }
  },
  {
    id: 'espiadinha',
    nome: 'Little peek',
    grupo: 'olhar',
    quando: 'idle; another agent did something',
    duracao: 1.5,
    pose: (t) => {
      // two saccades: right, left, back to center
      const g = 0.38 * leap(t, 0.1) - 0.72 * leap(t, 0.5) + 0.34 * leap(t, 0.95)
      return { olhar: look(g, -0.03 * (leap(t, 0.1) - leap(t, 0.95))) }
    }
  },
  {
    id: 'olha-por-cima-do-ombro',
    nome: 'Looks over the shoulder',
    grupo: 'olhar',
    quando: 'something happened behind, off screen; suspicious',
    duracao: 2.4,
    pose: (t) => {
      const j = window(t, 0.05, 0.45, 1.6, 2.3)
      return {
        corpo: { rot: -8 * j, x: -0.03 * j, sy: 1 - 0.02 * j },
        olhar: look(0.58 * j, -0.06 * j),
        olhos: both({ palpebra: 0.18 * j })
      }
    }
  },
  {
    id: 'segue-mosca',
    nome: 'Follows a fly',
    grupo: 'olhar',
    quando: 'idle, playful',
    duracao: 3.4,
    pose: (t) => {
      const j = window(t, 0, 0.3, 3, 3.4)
      return {
        corpo: { rot: Math.sin(t * 2.1) * 3 * j },
        olhar: look(Math.sin(t * 2.1) * 0.42 * j, (Math.sin(t * 3.3) * 0.22 - 0.08) * j),
        olhos: both({ tamanho: 1 + 0.05 * j })
      }
    }
  },
  {
    id: 'olha-o-ceu',
    nome: 'Looks at the sky',
    grupo: 'olhar',
    quando: 'idle, dreamy; thinking far away',
    duracao: 2.8,
    pose: (t) => {
      const j = window(t, 0.1, 0.6, 2, 2.7)
      return {
        corpo: { sy: 1 + 0.04 * j, sx: 1 - 0.02 * j, y: -0.02 * j },
        olhar: look(0, -0.42 * j),
        olhos: both({ tamanho: 1 + 0.06 * j })
      }
    }
  },
  {
    id: 'revira-olhos',
    nome: 'Rolls eyes',
    grupo: 'olhar',
    quando: 'repeated request; little patience (humorously)',
    duracao: 1.8,
    pose: (t) => {
      const j = window(t, 0, 0.2, 1.4, 1.8)
      const a = Math.PI * (1 - suave(clamp((t - 0.2) / 1)))
      return {
        corpo: { rot: -3 * j },
        olhar: look(Math.cos(a) * 0.4 * j, -Math.sin(a) * 0.36 * j),
        olhos: both({ palpebra: 0.32 * j })
      }
    }
  },
  {
    id: 'desconfia',
    nome: 'Gets suspicious',
    grupo: 'olhar',
    quando: 'strange answer; something does not add up',
    duracao: 2.4,
    pose: (t) => {
      const j = window(t, 0.05, 0.4, 1.8, 2.3)
      return {
        corpo: { rot: 3 * j, x: 0.015 * j },
        olhar: look(0.34 * j, 0.04 * j),
        olhos: both({ palpebra: 0.45 * j, palpebraAng: 10 * j })
      }
    }
  },

  /* ------------------------------------------------------------ corpo */
  {
    id: 'vira-esquerda',
    nome: 'Turns left',
    grupo: 'corpo',
    quando: 'whoever is talking is on the left; something caught attention to the side',
    duracao: 2.4,
    pose: turnFor(-1)
  },
  {
    id: 'vira-direita',
    nome: 'Turns right',
    grupo: 'corpo',
    quando: 'whoever is talking is on the right; something caught attention to the side',
    duracao: 2.4,
    pose: turnFor(1)
  },
  {
    id: 'espreguica',
    nome: 'Stretches',
    grupo: 'corpo',
    quando: 'back after a long time idle; start of the day',
    duracao: 2.8,
    pose: (t) => {
      const stretch = window(t, 0.2, 0.9, 1.5, 2)
      const drop = arco(clamp((t - 1.8) / 0.6))
      return {
        corpo: { sy: 1 + 0.12 * stretch - 0.05 * drop, sx: 1 - 0.08 * stretch + 0.04 * drop, y: -0.04 * stretch, rot: Math.sin(t * 3) * 3 * stretch },
        olhar: look(0, -0.2 * stretch),
        abertura: close(window(t, 0.3, 0.6, 1.5, 1.9)),
        pisca: false
      }
    }
  },
  {
    id: 'boceja',
    nome: 'Yawns',
    grupo: 'corpo',
    quando: 'late at night; long time without activity',
    duracao: 2.6,
    pose: (t) => {
      const doOpen = window(t, 0.2, 0.9, 1.4, 2)
      return {
        corpo: { sy: 1 + 0.07 * doOpen, sx: 1 - 0.03 * doOpen, rot: -4 * doOpen, y: -0.015 * doOpen },
        olhar: look(-0.05 * doOpen, -0.12 * doOpen),
        abertura: close(doOpen * 0.95),
        olhos: both({ sorriso: 0.1 * doOpen }),
        pisca: false
      }
    }
  },
  {
    id: 'cochila',
    nome: 'Dozes off and wakes',
    grupo: 'corpo',
    quando: 'waiting a long time; late night',
    duracao: 3.4,
    pose: (t) => {
      const fall = rise(t, 0.1, 2.1) * (1 - leap(t, 2.2))
      const startle = arco(clamp((t - 2.2) / 0.5))
      const z = clamp((t - 0.8) / 1.4)
      return {
        corpo: merge({ y: 0.05 * fall, rot: 7 * fall, sy: 1 - 0.04 * fall }, hop(t, 2.22, 0.3, 0.05)),
        olhar: look(0.02, 0.16 * fall - 0.08 * startle),
        abertura: close(fall),
        olhos: both({ tamanho: 1 + 0.12 * startle }),
        pisca: false,
        frente: t < 2.2 ? [ze(0.7 * R + z * 0.2 * R, -0.85 * R - z * 0.3 * R, 0.16 * R, arco(z) * 0.8)] : []
      }
    }
  },
  {
    id: 'balanca',
    nome: 'Sways',
    grupo: 'corpo',
    quando: 'idle, content; music, light mood',
    duracao: 2.8,
    pose: (t) => {
      const j = window(t, 0, 0.3, 2.4, 2.8)
      const b = Math.sin((t * TAU) / 1.4)
      return { corpo: { rot: 7 * b * j, x: 0.02 * b * j }, olhar: look(0.12 * b * j, -0.04 * j) }
    }
  },
  {
    id: 'pulinho',
    nome: 'Little hop',
    grupo: 'corpo',
    quando: 'small joy; simple task done',
    duracao: 1.1,
    pose: (t) => ({ corpo: hop(t, 0.12, 0.45, 0.1), olhar: look(0, -0.08 * arco(clamp(t / 0.8))) })
  },
  {
    id: 'pulo-duplo',
    nome: 'Double hop',
    grupo: 'corpo',
    quando: 'excited; received something good',
    duracao: 1.6,
    pose: (t) => ({
      corpo: merge(hop(t, 0.1, 0.4, 0.1), hop(t, 0.62, 0.42, 0.12)),
      olhar: look(0, -0.1 * arco(clamp(t / 1.3))),
      olhos: both({ tamanho: 1 + 0.06 * arco(clamp(t / 1.3)) })
    })
  },
  {
    id: 'encolhe',
    nome: 'Shrinks',
    grupo: 'corpo',
    quando: 'got scolded; the agent\'s own mistake',
    duracao: 2,
    pose: (t) => {
      const j = window(t, 0, 0.3, 1.5, 2)
      return {
        corpo: { sy: 1 - 0.1 * j, sx: 1 + 0.06 * j, y: 0.045 * j },
        olhar: look(-0.1 * j, 0.25 * j),
        olhos: both({ palpebra: 0.22 * j, palpebraAng: -10 * j, tamanho: 1 - 0.05 * j })
      }
    }
  },
  {
    id: 'inclina-curioso',
    nome: 'Tilts curiously',
    grupo: 'corpo',
    quando: 'new question; something different appeared',
    duracao: 2.2,
    pose: (t) => {
      const j = window(t, 0.05, 0.4, 1.6, 2.1)
      return {
        corpo: { rot: 11 * j, x: 0.01 * j },
        olhar: look(0.1 * j, -0.06 * j),
        olhos: [{ tamanho: 1 - 0.03 * j }, { tamanho: 1 + 0.08 * j, h: 0.62 + 0.04 * j }]
      }
    }
  },
  {
    id: 'rodopio',
    nome: 'Spins',
    grupo: 'corpo',
    quando: 'quick celebration; switched mode',
    duracao: 1.4,
    pose: (t) => {
      const p = saida(clamp((t - 0.05) / 1.1))
      return { corpo: { rot: 360 * p, sy: 1 - 0.08 * arco(p), sx: 1 - 0.08 * arco(p) } }
    }
  },
  {
    id: 'respira-fundo',
    nome: 'Breathes deeply',
    grupo: 'corpo',
    quando: 'before a big task; after a mistake',
    duracao: 3,
    pose: (t) => {
      const fill = window(t, 0.1, 1.2, 1.5, 2.6)
      const deflate = arco(clamp((t - 1.5) / 1.3))
      return {
        corpo: { sy: 1 + 0.06 * fill - 0.03 * deflate, sx: 1 + 0.03 * fill + 0.02 * deflate, y: -0.015 * fill },
        olhar: look(0, -0.12 * fill + 0.08 * deflate),
        abertura: close(window(t, 0.9, 1.2, 1.7, 2.1)),
        pisca: false
      }
    }
  },
  {
    id: 'treme-frio',
    nome: 'Shivers with cold',
    grupo: 'corpo',
    quando: 'winter game; small scare',
    duracao: 2,
    pose: (t) => {
      const j = window(t, 0, 0.2, 1.6, 2)
      return {
        corpo: { x: Math.sin(t * 47) * 0.012 * j, sy: 1 - 0.04 * j, sx: 1 + 0.02 * j },
        olhar: look(0, 0.06 * j),
        olhos: both({ palpebra: 0.2 * j, tamanho: 1 - 0.05 * j })
      }
    }
  },

  /* ------------------------------------------------------------ ponteiro */
  {
    id: 'segue-ponteiro',
    nome: 'Follows the pointer',
    grupo: 'ponteiro',
    quando: 'the mouse passed near or stopped over the agent\'s card',
    duracao: 4,
    segue: true,
    pose: () => ({})
  },
  {
    id: 'encara-ponteiro',
    nome: 'Stares at the pointer',
    grupo: 'ponteiro',
    quando: 'the mouse stayed still over the agent',
    duracao: 3.2,
    segue: true,
    pose: (t) => {
      const j = window(t, 0, 0.3, 2.8, 3.2)
      return { olhos: both({ tamanho: 1 + 0.1 * j, w: 0.3 + 0.03 * j }), pisca: false }
    }
  },
  {
    id: 'vigia-ponteiro',
    nome: 'Watches the pointer',
    grupo: 'ponteiro',
    quando: 'the mouse hovering without clicking; suspicious',
    duracao: 3.6,
    segue: true,
    pose: (t) => {
      const j = window(t, 0, 0.4, 3.1, 3.6)
      return { corpo: { rot: 3 * j }, olhos: both({ palpebra: 0.42 * j, palpebraAng: 9 * j }) }
    }
  },
  {
    id: 'brinca-ponteiro',
    nome: 'Plays with the pointer',
    grupo: 'ponteiro',
    quando: 'the mouse moving fast near the agent',
    duracao: 3.2,
    segue: true,
    pose: (t) => ({
      corpo: merge(hop(t, 0.3, 0.32, 0.05), hop(t, 1.2, 0.32, 0.05), hop(t, 2.1, 0.32, 0.05)),
      olhos: both({ tamanho: 1 + 0.06 * window(t, 0, 0.3, 2.8, 3.2), sorriso: 0.2 * window(t, 0, 0.3, 2.8, 3.2) })
    })
  },
  {
    id: 'ignora-ponteiro',
    nome: 'Ignores the pointer',
    grupo: 'ponteiro',
    quando: 'the mouse insists; the agent is busy',
    duracao: 2.4,
    pose: (t) => {
      const glance = window(t, 0.05, 0.25, 0.7, 0.8)
      const turn = window(t, 0.75, 1.1, 1.9, 2.4)
      return {
        corpo: { rot: -6 * turn, x: -0.02 * turn },
        olhar: look(0.3 * glance - 0.45 * turn, -0.05 * glance - 0.12 * turn),
        olhos: both({ palpebra: 0.38 * turn })
      }
    }
  },

  /* ------------------------------------------------------------ plataforma */
  {
    id: 'le-mensagem',
    nome: 'Reads the message',
    grupo: 'plataforma',
    quando: 'a message arrived for the agent; opened the conversation',
    duracao: 3.6,
    pose: (t) => {
      const j = window(t, 0, 0.3, 3.2, 3.6)
      // three lines: each sweeps left to right and jumps to the next
      const u = Math.max(0, t - 0.3)
      const line = Math.min(2, Math.floor(u))
      const inside = clamp((u - line) / 0.85)
      return {
        corpo: { y: 0.01 * j },
        olhar: look((-0.3 + 0.6 * inside) * j, (0.14 + 0.08 * line) * j),
        olhos: both({ palpebra: 0.14 * j })
      }
    }
  },
  {
    id: 'acompanha-digitacao',
    nome: 'Follows whoever types',
    grupo: 'plataforma',
    quando: 'someone is typing in this agent\'s chat',
    duracao: 3.2,
    pose: (t) => {
      const j = window(t, 0, 0.3, 2.8, 3.2)
      const tick = Math.abs(Math.sin(t * 9.5))
      return {
        corpo: { y: -0.008 * tick * j },
        olhar: look((0.05 + Math.sin(t * 2.4) * 0.12) * j, 0.34 * j),
        olhos: both({ tamanho: 1 + 0.03 * j })
      }
    }
  },
  {
    id: 'ouve-atento',
    nome: 'Listens closely',
    grupo: 'plataforma',
    quando: 'someone talks to the agent (audio, call); long message arriving',
    duracao: 2.8,
    pose: (t) => {
      const j = window(t, 0, 0.35, 2.3, 2.8)
      return {
        corpo: { sy: 1 + 0.03 * j, y: -0.012 * j },
        olhar: look(0, -0.04 * j),
        olhos: both({ h: 0.62 + 0.06 * j, tamanho: 1 + 0.06 * j })
      }
    }
  },
  {
    id: 'chegou-mensagem',
    nome: 'Message arrived',
    grupo: 'plataforma',
    quando: 'new message for the agent, before opening',
    duracao: 1.8,
    pose: (t, wearingHat) => {
      const glance = window(t, 0.15, 0.3, 1.2, 1.6)
      const q = clamp((t - 0.12) / 0.4)
      const [px, py] = wearingHat ? [1.23 * R, -0.33 * R] : [Math.cos(NOTICE_ANGLE) * R, Math.sin(NOTICE_ANGLE) * R]
      return {
        corpo: hop(t, 0, 0.38, 0.07),
        olhar: look(0.32 * glance, -0.24 * glance),
        frente: [{ k: 'ponto', cx: px, cy: py, r: 0.11 * R * saida(clamp(q * 3)), a: 1 - rise(t, 1.3, 1.7), cor: 'aviso', borda: true }]
      }
    }
  },
  {
    id: 'enviou',
    nome: 'Sent',
    grupo: 'plataforma',
    quando: 'the agent just sent a reply',
    duracao: 1.6,
    pose: (t) => {
      const push = arco(clamp((t - 0.1) / 0.5))
      const follow = window(t, 0.3, 0.6, 1.1, 1.5)
      return {
        corpo: { sy: 1 - 0.05 * arco(clamp(t / 0.25)) + 0.04 * push, y: -0.03 * push },
        olhar: look(0.3 * follow, -0.35 * follow),
        olhos: both({ sorriso: 0.25 * follow })
      }
    }
  },
  {
    id: 'confere-lista',
    nome: 'Checks the list',
    grupo: 'plataforma',
    quando: 'listing tasks, files or results',
    duracao: 3.2,
    pose: (t) => {
      const j = window(t, 0, 0.3, 2.8, 3.2)
      // goes down in steps, like someone ticking item by item
      const a = -0.1 + 0.11 * (leap(t, 0.4) + leap(t, 0.9) + leap(t, 1.4) + leap(t, 1.9))
      return {
        corpo: { y: 0.008 * j },
        olhar: look(-0.15 * j, a * j),
        olhos: both({ palpebra: 0.12 * j })
      }
    }
  },
  {
    id: 'espera-resposta',
    nome: 'Waits for the answer',
    grupo: 'plataforma',
    quando: 'the agent asked something and waits for the human',
    duracao: 3.2,
    pose: (t) => {
      const j = window(t, 0, 0.3, 2.8, 3.2)
      const hit = merge(hop(t, 0.4, 0.18, 0.015), hop(t, 0.9, 0.18, 0.015), hop(t, 1.4, 0.18, 0.015), hop(t, 1.9, 0.18, 0.015))
      return {
        corpo: merge(hit, { rot: 2 * j }),
        olhar: look(0.3 * window(t, 0.2, 0.4, 1.3, 1.5) - 0.2 * window(t, 1.6, 1.8, 2.5, 2.8), 0.04 * j)
      }
    }
  },
  {
    id: 'concorda',
    nome: 'Agrees',
    grupo: 'plataforma',
    quando: 'received a clear instruction; human confirmed',
    duracao: 1.6,
    pose: (t) => {
      const j = window(t, 0, 0.15, 1.3, 1.6)
      const wave = Math.abs(Math.sin(clamp((t - 0.15) / 1.1) * TAU))
      return { corpo: { y: 0.015 * wave * j }, olhar: look(0, (0.26 * wave - 0.04) * j), olhos: both({ sorriso: 0.2 * j }) }
    }
  },
  {
    id: 'discorda',
    nome: 'Disagrees',
    grupo: 'plataforma',
    quando: 'request the agent cannot do; input error',
    duracao: 1.6,
    pose: (t) => {
      const j = window(t, 0, 0.15, 1.2, 1.6)
      const not = Math.sin(t * 17) * Math.exp(-t * 1.6)
      return {
        corpo: { rot: 3 * not * j, x: 0.01 * not * j },
        olhar: look(0.3 * not * j, 0.04 * j),
        olhos: both({ palpebra: 0.16 * j })
      }
    }
  },
  {
    id: 'pensa-rapido',
    nome: 'Thinks fast',
    grupo: 'plataforma',
    quando: 'short question; the agent will answer soon',
    duracao: 2,
    pose: (t, wearingHat) => {
      const j = window(t, 0, 0.25, 1.5, 1.95)
      const bubble = arco(clamp((t - 0.25) / 1.4))
      return {
        corpo: { rot: 4 * j },
        olhar: look(0.28 * j, -0.28 * j),
        olhos: both({ palpebra: 0.1 * j, palpebraAng: -6 * j }),
        frente: [{ k: 'ponto', cx: (wearingHat ? 1.2 : 0.82) * R, cy: (wearingHat ? -1.41 : -1.12) * R, r: 0.07 * R * bubble, a: bubble, cor: 'corpo' }]
      }
    }
  },
  {
    id: 'eureca',
    nome: 'Eureka',
    grupo: 'plataforma',
    quando: 'the agent found the solution or the cause of a problem',
    duracao: 1.8,
    pose: (t) => {
      const glow = clamp((t - 0.15) / 0.8)
      return {
        corpo: hop(t, 0.1, 0.4, 0.11),
        olhar: look(0, -0.15 * arco(clamp(t / 1.5))),
        olhos: both({ tamanho: 1 + 0.15 * arco(clamp(t / 1.5)), w: 0.3 + 0.04 * arco(clamp(t / 1.5)) }),
        frente: [star(0.7 * R, -1.05 * R, 0.14 * R * arco(glow), 1, glow * 80)]
      }
    }
  },
  {
    id: 'ops',
    nome: 'Oops',
    grupo: 'plataforma',
    quando: 'small error; tool failed and the agent will try again',
    duracao: 1.9,
    pose: (t) => {
      const startle = arco(clamp(t / 0.4))
      const withoutCharm = window(t, 0.4, 0.7, 1.4, 1.9)
      const p = clamp((t - 0.3) / 1.3)
      return {
        corpo: { x: -0.025 * startle, sy: 1 - 0.04 * startle, rot: -4 * withoutCharm },
        olhar: look(-0.1 * withoutCharm, 0.12 * withoutCharm),
        olhos: both({ w: 0.3 + 0.04 * startle, tamanho: 1 + 0.08 * startle, palpebra: 0.2 * withoutCharm }),
        frente: [drop(0.7 * R, -0.7 * R + p * 0.25 * R, 0.12 * R, arco(p) * 0.85)]
      }
    }
  },
  {
    id: 'comemora',
    nome: 'Celebrates',
    grupo: 'plataforma',
    quando: 'big task completed; deploy, PR approved',
    duracao: 2.2,
    pose: (t) => {
      const happy = window(t, 0, 0.2, 1.8, 2.2)
      const stars = [
        [-1.1, -0.6, -20],
        [1.15, -0.75, 15],
        [0.85, -1.2, -35]
      ].map(([x, y, g], k) => {
        const p = clamp((t - 0.1 - k * 0.12) / 0.9)
        return star(x! * R, y! * R, 0.11 * R * arco(p), 1, g! + p * 90)
      })
      return {
        corpo: merge(hop(t, 0.05, 0.42, 0.12), hop(t, 0.62, 0.34, 0.06)),
        olhar: look(0, -0.08 * happy),
        olhos: both({ sorriso: 0.55 * happy, w: 0.3 + 0.03 * happy }),
        pisca: false,
        frente: stars
      }
    }
  },
  {
    id: 'carregando',
    nome: 'Loading',
    grupo: 'plataforma',
    quando: 'waiting for a tool or page to load',
    duracao: 3,
    pose: (t) => {
      const j = window(t, 0, 0.3, 2.6, 3)
      const a = t * 4.2
      return {
        corpo: { giroPetala: 40 * t * j },
        olhar: look(Math.cos(a) * 0.25 * j, Math.sin(a) * 0.16 * j - 0.04 * j)
      }
    }
  },
  {
    id: 'percebe-alerta',
    nome: 'Notices a problem',
    grupo: 'plataforma',
    quando: 'a warning appeared on screen; something needs attention',
    duracao: 1.8,
    pose: (t, wearingHat) => {
      const s = saida(clamp((t - 0.05) / 0.2))
      const some = 1 - rise(t, 1.3, 1.75)
      return {
        corpo: { y: -0.04 * arco(clamp(t / 0.25)), x: Math.sin(t * 40) * 0.012 * Math.exp(-t * 3) },
        olhar: look(0.2 * some, -0.1 * some),
        olhos: both({ w: 0.3 + 0.04 * some, h: 0.62 + 0.08 * some, tamanho: 1 + 0.1 * some }),
        frente: exclamation((wearingHat ? 1.38 : 0.9) * R, (wearingHat ? -0.99 : -1.02) * R, 0.28 * R * s, some, 8)
      }
    }
  },

  /* ------------------------------------------------------------ emocao */
  {
    id: 'ri',
    nome: 'Laughs',
    grupo: 'emocao',
    quando: 'human sent a joke or a laughing emoji',
    duracao: 2,
    pose: (t) => {
      const j = window(t, 0, 0.15, 1.6, 2)
      const shake = Math.abs(Math.sin(t * 14)) * Math.exp(-t * 0.6)
      return {
        corpo: { y: -0.022 * shake * j, sy: 1 + 0.02 * shake * j, rot: Math.sin(t * 7) * 3 * j },
        olhar: look(0, -0.1 * j),
        olhos: both({ sorriso: 0.65 * j, palpebra: 0.1 * j }),
        pisca: false
      }
    }
  },
  {
    id: 'suspira',
    nome: 'Sighs',
    grupo: 'emocao',
    quando: 'boring or repeated task; waited a lot',
    duracao: 2.4,
    pose: (t) => {
      const fill = arco(clamp(t / 0.6))
      const wilt = window(t, 0.5, 1.1, 1.8, 2.4)
      return {
        corpo: { sy: 1 + 0.03 * fill - 0.06 * wilt, sx: 1 + 0.04 * wilt, y: 0.03 * wilt },
        olhar: look(-0.05 * wilt, 0.18 * wilt),
        olhos: both({ palpebra: 0.36 * wilt, palpebraAng: -12 * wilt })
      }
    }
  },
  {
    id: 'assusta',
    nome: 'Gets scared',
    grupo: 'emocao',
    quando: 'sudden change on screen; loud sound; serious error',
    duracao: 1.6,
    pose: (t) => {
      const j = window(t, 0, 0.08, 1.1, 1.6)
      const damp = Math.exp(-t * 3)
      return {
        corpo: { y: -0.06 * arco(clamp(t / 0.26)), x: Math.sin(t * 44) * 0.02 * damp, sy: 1 + 0.05 * damp * Math.cos(t * 18) },
        olhar: look(0, -0.05 * j),
        olhos: both({ w: 0.3 + 0.05 * j, h: 0.62 + 0.12 * j, tamanho: 1 + 0.14 * j }),
        pisca: false
      }
    }
  },
  {
    id: 'timido',
    nome: 'Shy',
    grupo: 'emocao',
    quando: 'received a compliment; they thanked the agent',
    duracao: 2.6,
    pose: (t) => {
      const j = window(t, 0.05, 0.45, 2, 2.6)
      return {
        corpo: { sy: 1 - 0.04 * j, sx: 1 + 0.02 * j, y: 0.02 * j, rot: -5 * j },
        olhar: look(-0.34 * j, 0.28 * j),
        olhos: both({ palpebra: 0.22 * j, sorriso: 0.25 * j })
      }
    }
  },
  {
    id: 'bravo',
    nome: 'Grumpy',
    grupo: 'emocao',
    quando: 'many clicks in a row; task canceled midway (humorously)',
    duracao: 2,
    pose: (t) => {
      const j = window(t, 0, 0.2, 1.5, 2)
      return {
        corpo: { x: Math.sin(t * 30) * 0.008 * j, sy: 1 - 0.03 * j, sx: 1 + 0.02 * j },
        olhar: look(0, 0.04 * j),
        olhos: both({ palpebra: 0.3 * j, palpebraAng: 22 * j }),
        atras: [{ k: 'anel', cx: 0, cy: 0, r: R * (1.02 + 0.3 * clamp(t / 0.6)), w: 2.5 * (1 - clamp(t / 0.6)), a: 0.4 * (1 - clamp(t / 0.6)), cor: 'alerta' }]
      }
    }
  },
  {
    id: 'orgulhoso',
    nome: 'Proud',
    grupo: 'emocao',
    quando: 'the agent delivered something hard; praise for the result',
    duracao: 2.4,
    pose: (t) => {
      const j = window(t, 0.05, 0.45, 1.9, 2.4)
      return {
        corpo: { sy: 1 + 0.05 * j, sx: 1 - 0.015 * j, y: -0.015 * j, rot: 3 * j },
        olhar: look(0.05 * j, -0.12 * j),
        olhos: both({ palpebra: 0.34 * j, sorriso: 0.3 * j }),
        pisca: false
      }
    }
  },
  {
    id: 'piscada-dupla',
    nome: 'Double wink',
    grupo: 'emocao',
    quando: 'light surprise; "what do you mean?"',
    duracao: 1.1,
    pose: (t) => {
      const f = Math.max(blinkIn(t, 0.2), blinkIn(t, 0.5))
      return { abertura: close(f), olhos: both({ tamanho: 1 + 0.05 * arco(clamp(t / 1)) }), pisca: false }
    }
  },
  {
    id: 'confuso',
    nome: 'Confused',
    grupo: 'emocao',
    quando: 'ambiguous request; the agent will ask a question',
    duracao: 2.4,
    pose: (t) => {
      const j = window(t, 0, 0.3, 2, 2.4)
      const side = Math.sin(clamp((t - 0.2) / 1.8) * TAU)
      return {
        corpo: { rot: 7 * side * j },
        olhar: look(0.2 * side * j, -0.1 * j),
        olhos: [{ tamanho: 1 - 0.1 * j, palpebra: 0.15 * j }, { tamanho: 1 + 0.1 * j }]
      }
    }
  },
  {
    id: 'aliviado',
    nome: 'Relieved',
    grupo: 'emocao',
    quando: 'an error was fixed; the test passed after failing',
    duracao: 2.4,
    pose: (t) => {
      const drop = window(t, 0.3, 0.9, 1.8, 2.4)
      return {
        corpo: { sy: 1 + 0.03 * arco(clamp(t / 0.5)) - 0.05 * drop, sx: 1 + 0.03 * drop, y: 0.02 * drop },
        olhar: look(0, 0.04 * drop),
        olhos: both({ sorriso: 0.3 * drop }),
        abertura: close(0.85 * window(t, 0.3, 0.6, 1.4, 1.8)),
        pisca: false
      }
    }
  },

  /* ------------------------------------------------------------ mais olhar e corpo */
  {
    id: 'olha-diagonal',
    nome: 'Looks at the top corner',
    grupo: 'olhar',
    quando: 'remembering something; looking for an idea',
    duracao: 2,
    pose: (t) => {
      const j = window(t, 0.05, 0.3, 1.5, 1.9)
      return { corpo: { rot: -3 * j }, olhar: look(-0.36 * j, -0.3 * j), olhos: both({ palpebra: 0.1 * j }) }
    }
  },
  {
    id: 'olha-chao',
    nome: 'Looks at the bottom corner',
    grupo: 'olhar',
    quando: 'near the conversation list or the footer; idle',
    duracao: 1.9,
    pose: (t) => {
      const j = window(t, 0.05, 0.3, 1.4, 1.85)
      return { corpo: { rot: 3 * j }, olhar: look(0.34 * j, 0.32 * j) }
    }
  },
  {
    id: 'saltita',
    nome: 'Skips',
    grupo: 'corpo',
    quando: 'very excited; several good news in a row',
    duracao: 2.2,
    pose: (t) => ({
      corpo: merge(hop(t, 0.05, 0.3, 0.06), hop(t, 0.55, 0.3, 0.06), hop(t, 1.05, 0.3, 0.06), hop(t, 1.55, 0.3, 0.06)),
      olhos: both({ sorriso: 0.3 * window(t, 0, 0.2, 1.8, 2.2) })
    })
  },
  {
    id: 'estica-para-ver',
    nome: 'Stretches to see',
    grupo: 'corpo',
    quando: 'something appeared above the agent on screen',
    duracao: 2.2,
    pose: (t) => {
      const j = window(t, 0.05, 0.5, 1.6, 2.2)
      return {
        corpo: { sy: 1 + 0.1 * j, sx: 1 - 0.06 * j, y: -0.05 * j, rot: 2 * j },
        olhar: look(0.12 * j, -0.32 * j),
        olhos: both({ tamanho: 1 + 0.06 * j })
      }
    }
  },
  {
    id: 'murcha',
    nome: 'Wilts',
    grupo: 'emocao',
    quando: 'task failed for good; conversation ended unsuccessfully',
    duracao: 2.6,
    pose: (t) => {
      const j = window(t, 0.05, 0.7, 2, 2.6)
      return {
        corpo: { sy: 1 - 0.08 * j, sx: 1 + 0.05 * j, y: 0.04 * j, rot: -4 * j, petala: 1 - 0.25 * j },
        olhar: look(-0.06 * j, 0.2 * j),
        olhos: both({ palpebra: 0.3 * j, palpebraAng: -18 * j, tamanho: 1 - 0.05 * j })
      }
    }
  }
]

export const BY_REACTION_ID = new Map<string, DefReaction>(REACTIONS.map((r) => [r.id, r]))

/** Duration of the envelope edges: how long the reaction takes to enter and to leave. */
export const ENTER_REACTION = 0.22
export const EXIT_REACTION = 0.35

/**
 * Weight of the reaction at local instant `u`: rises at the start, falls at the end, 0 outside.
 * The poses already start and end near rest; the envelope guarantees the
 * swap never jumps.
 */
export function reactionWeight(def: DefReaction, u: number): number {
  if (u < 0 || u >= def.duracao) return 0
  return Math.min(suave(clamp(u / ENTER_REACTION)), suave(clamp((def.duracao - u) / EXIT_REACTION)))
}

