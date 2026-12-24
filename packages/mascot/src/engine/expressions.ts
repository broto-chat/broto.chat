/**
 * The 16 resting expressions of the Broto. Each one is just an eye shape, a
 * gaze offset and, sometimes, a body manner: the engine does the rest (blinking,
 * breathing, saccades, following the pointer).
 *
 * The face has only two eyes, so emotion lives in four controls: eyelid height,
 * eyelid angle (angry pulls the inner corner down, sad the
 * outer one), the bottom curve (the happy eye becomes an arc) and size.
 */
import { lerp } from './base'
import type { PoseBody } from './shape'
import { mixPair, pair, type EyePair } from './eyes'

export type ExpressionId =
  | 'neutre'
  | 'attentif'
  | 'surpris'
  | 'excite'
  | 'heureux'
  | 'hilare'
  | 'colere'
  | 'triste'
  | 'effraye'
  | 'mefiant'
  | 'confus'
  | 'curieux'
  | 'fier'
  | 'timide'
  | 'blase'
  | 'somnolent'

export interface Expression {
  id: ExpressionId
  olhos: EyePair
  /** fixed gaze offset, in radians */
  olhar: { guinada: number; arfagem: number }
  /** body adjustments added to breathing (rotation in degrees, the rest as a fraction) */
  corpo: Partial<Pick<PoseBody, 'y' | 'sx' | 'sy' | 'rot'>>
  /** body tremor, as a fraction of R (scared) */
  treme: number
  /** continuous hop, as a fraction of R (excited) */
  saltita: number
}

const look = (yaw = 0, pitch = 0) => ({ guinada: yaw, arfagem: pitch })

function expr(
  id: ExpressionId,
  eyes: EyePair,
  extra: Partial<Omit<Expression, 'id' | 'olhos'>> = {}
): Expression {
  return { id, olhos: eyes, olhar: look(), corpo: {}, treme: 0, saltita: 0, ...extra }
}

export const EXPRESSIONS: Expression[] = [
  expr('neutre', pair()),
  expr('attentif', pair({ h: 0.66, tamanho: 1.04 }), { olhar: look(0, -0.05) }),
  expr('surpris', pair({ w: 0.34, h: 0.7, tamanho: 1.12 }), {
    olhar: look(0, -0.06),
    corpo: { sy: 1.025, sx: 0.985 }
  }),
  expr('excite', pair({ w: 0.32, h: 0.68, sorriso: 0.12, tamanho: 1.06 }), {
    olhar: look(0, -0.08),
    saltita: 0.035
  }),
  expr('heureux', pair({ w: 0.32, sorriso: 0.5 }), { olhar: look(0, -0.04) }),
  expr('hilare', pair({ w: 0.34, sorriso: 0.7, palpebra: 0.08, inclina: -6 }), {
    olhar: look(0, -0.1),
    saltita: 0.02,
    corpo: { rot: -3 }
  }),
  expr('colere', pair({ h: 0.56, palpebra: 0.3, palpebraAng: 24 }), {
    olhar: look(0, 0.04),
    corpo: { sy: 0.985, sx: 1.01 }
  }),
  expr('triste', pair({ palpebra: 0.24, palpebraAng: -20, tamanho: 0.96 }), {
    olhar: look(0, 0.14),
    corpo: { sy: 0.975, sx: 1.012, y: 0.02 }
  }),
  expr('effraye', pair({ w: 0.24, h: 0.7, tamanho: 0.98 }), {
    olhar: look(0, -0.04),
    treme: 0.006,
    corpo: { sy: 1.02, sx: 0.985 }
  }),
  expr('mefiant', pair({ palpebra: 0.4, palpebraAng: 6 }), { olhar: look(0.2, 0.02) }),
  expr('confus', pair({}, { h: 0.5, palpebra: 0.16, inclina: 8 }, { h: 0.66, inclina: -6 }), {
    olhar: look(-0.08, -0.06),
    corpo: { rot: -5 }
  }),
  expr('curieux', pair({}, { tamanho: 0.94 }, { tamanho: 1.12, h: 0.66 }), {
    olhar: look(0.14, -0.06),
    corpo: { rot: 6 }
  }),
  expr('fier', pair({ palpebra: 0.3, palpebraAng: -6, sorriso: 0.18 }), {
    olhar: look(0, -0.14),
    corpo: { sy: 1.012 }
  }),
  expr('timide', pair({ sorriso: 0.28, tamanho: 0.92 }), {
    olhar: look(-0.22, 0.15),
    corpo: { rot: -4, sy: 0.99 }
  }),
  expr('blase', pair({ palpebra: 0.46, palpebraAng: 0 }), { olhar: look(0.06, 0.02) }),
  expr('somnolent', pair({ palpebra: 0.58, palpebraAng: -4 }), {
    olhar: look(0, 0.06),
    corpo: { sy: 0.98, y: 0.015 }
  })
]

export const EXPRESSION_BY_ID = new Map<string, Expression>(EXPRESSIONS.map((e) => [e.id, e]))
export const DEFAULT_EXPRESSION: ExpressionId = 'neutre'
export const NEUTRAL = EXPRESSION_BY_ID.get('neutre')!

export function mixExpression(a: Expression, b: Expression, t: number): Expression {
  const c = (k: 'y' | 'sx' | 'sy' | 'rot', base: number) => lerp(a.corpo[k] ?? base, b.corpo[k] ?? base, t)
  return {
    id: t < 0.5 ? a.id : b.id,
    olhos: mixPair(a.olhos, b.olhos, t),
    olhar: {
      guinada: lerp(a.olhar.guinada, b.olhar.guinada, t),
      arfagem: lerp(a.olhar.arfagem, b.olhar.arfagem, t)
    },
    corpo: { y: c('y', 0), sx: c('sx', 1), sy: c('sy', 1), rot: c('rot', 0) },
    treme: lerp(a.treme, b.treme, t),
    saltita: lerp(a.saltita, b.saltita, t)
  }
}
