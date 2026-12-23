/**
 * The Broto eyes: two capsules attached to an invisible sphere inside the body.
 *
 * ## Why a sphere
 *
 * Looking sideways is not sliding the eyes: it is turning the head. Each eye is a
 * mark on the surface of a sphere of radius `CABECA`. The gaze turns the sphere
 * (yaw and pitch) and the mark is projected from the front, with no perspective. From this
 * come three things with no fine tuning:
 *
 * - **the eye moves**: the mark goes to the side the head turned to;
 * - **the eye narrows**: near the edge of the sphere the surface is in profile, and
 *   a piece of it seen from the side is compressed in the radial direction. It is what makes the
 *   eye on the side it looks toward get smaller, and it is what sells the 3D;
 * - **the eye tilts**: on a diagonal the radial compression is not aligned with
 *   the axes, so the capsule lies down a little by itself.
 *
 * The compression is a matrix, `I + (k − 1)·u·uᵀ`: it shrinks by `k` in the radial
 * direction `u` and leaves the tangent direction intact. `k` is the current depth over
 * the depth at rest, raised to `EXAGERO` so the effect reads well on a small
 * avatar, and it never exceeds 1: an eye that grows when looking sideways breaks the
 * illusion at once.
 *
 * The idea of treating the eye as a mark on a sphere comes from Blobatar (MIT); the
 * formulation, the numbers and the code are the Broto's.
 */
import {
  caminhoFechado,
  clamp,
  escala,
  gira,
  identidade,
  lerp,
  multiplica,
  R,
  translada,
  type Matriz,
  type Ponto
} from './base'

/** Radius of the head sphere, as a fraction of R. Smaller than the body, so the eye does not stick out. */
export const CABECA = 0.93
/** Half the distance between the eyes at rest, as a fraction of R. */
export const AFASTAMENTO = 0.235
/** Height of the eyes at rest (negative = above the center). */
export const ALTURA = -0.04
/** Minimum depth: the eye stops at the edge instead of going behind the head. */
export const BORDA = 0.3
/** Compression exponent: > 1 makes the narrowing more visible. */
export const EXAGERO = 1.6
/** Minimum width a side eye keeps, as a fraction of the width at rest. */
export const MINIMO = 0.28
/** Maximum yaw and pitch, in radians. */
export const GUINADA_MAX = 0.6
export const ARFAGEM_MAX = 0.42

/** Shape of an eye, independent of where it is. Measures as a fraction of R. */
export interface FormaOlho {
  /** width of the capsule */
  w: number
  /** height of the capsule */
  h: number
  /** tilt in degrees; positive = top outward from the face */
  inclina: number
  /** 0 to 1: how far the upper eyelid comes down */
  palpebra: number
  /** degrees; positive = inner corner lower (angry), negative = outer (sad) */
  palpebraAng: number
  /** 0 to 1: how far the lower edge rises in the middle (happy eye, arched) */
  sorriso: number
  /** position adjustment, as a fraction of R */
  dx: number
  dy: number
  /** uniform scale */
  tamanho: number
}

export const OLHO_REPOUSO: FormaOlho = {
  w: 0.3,
  h: 0.62,
  inclina: 0,
  palpebra: 0,
  palpebraAng: 0,
  sorriso: 0,
  dx: 0,
  dy: 0,
  tamanho: 1
}

/** A pair of eyes: [left, right], from the point of view of whoever looks at the screen. */
export type ParDeOlhos = [FormaOlho, FormaOlho]

/** Builds a symmetric pair, with optional adjustments on one side only. */
export function par(
  base: Partial<FormaOlho> = {},
  esquerdo: Partial<FormaOlho> = {},
  direito: Partial<FormaOlho> = {}
): ParDeOlhos {
  return [
    { ...OLHO_REPOUSO, ...base, ...esquerdo },
    { ...OLHO_REPOUSO, ...base, ...direito }
  ]
}

export function misturaOlho(a: FormaOlho, b: FormaOlho, t: number): FormaOlho {
  const out = { ...a }
  for (const k of Object.keys(a) as (keyof FormaOlho)[]) out[k] = lerp(a[k], b[k], t)
  return out
}

export const misturaPar = (a: ParDeOlhos, b: ParDeOlhos, t: number): ParDeOlhos => [
  misturaOlho(a[0], b[0], t),
  misturaOlho(a[1], b[1], t)
]

/* ------------------------------------------------------------ contorno */

const AMOSTRAS = 96
/** width of the cut transition, as a fraction of the eye width: rounds the corners */
const CANTO = 0.3

/** max(a, b) with the corner rounded over a band of width `k` */
const maxSuave = (a: number, b: number, k: number) => (a + b + Math.sqrt((a - b) ** 2 + k * k)) / 2
const minSuave = (a: number, b: number, k: number) => (a + b - Math.sqrt((a - b) ** 2 + k * k)) / 2

/**
 * Outline of the eye in local coordinates (center at the origin, viewBox units),
 * with the eyelids already applied. `lado` is -1 for the left eye and +1 for the
 * right: it decides which corner is the inner one.
 */
export function contornoDoOlho(f: FormaOlho, lado: -1 | 1): Ponto[] {
  const w = f.w * R
  // the happy eye shrinks a little: an arch that is too high becomes a horseshoe
  const h = Math.max(f.h * (1 - 0.15 * f.sorriso), f.w) * R
  const raio = w / 2
  const reta = h / 2 - raio
  // perimeter of the standing capsule: two straight lines and two half turns
  const lados = [reta * 2, Math.PI * raio, reta * 2, Math.PI * raio]
  const total = lados.reduce((a, b) => a + b, 0)

  const ang = (f.palpebraAng * Math.PI) / 180
  // the eyelid lightly follows the eye curve (rises a little in the middle), never a ruler
  const topo = (x: number) =>
    -h / 2 + f.palpebra * h + Math.tan(ang) * x * -lado - Math.min(1, f.palpebra * 6) * w * 0.07 * (1 - ((2 * x) / w) ** 2)
  // The lower edge follows the upper curve, at a thickness that the smile
  // reduces: the eye becomes an arc of equal thickness, without "legs" at the ends.
  const espessura = h - f.sorriso * (h - 0.34 * w)
  // The lower arc uses a circle 25% wider than the capsule: it meets the
  // sides at an open angle, and the tip of the happy eye is round, not needle-like.
  const largo = raio * 1.25
  const baixo = (x: number) =>
    Math.min(h / 2, -reta - Math.sqrt(Math.max(0, largo * largo - x * x)) + (largo - raio) + espessura)

  // with no eyelid or smile, the outline stays intact (the soft maximum
  // would flatten the top of a neutral eye)
  const temPalpebra = f.palpebra > 0.005 || Math.abs(f.palpebraAng) > 0.5
  const temSorriso = f.sorriso > 0.005
  const canto = w * CANTO

  const pts: Ponto[] = []
  for (let i = 0; i < AMOSTRAS; i++) {
    let s = (i / AMOSTRAS) * total
    let x = 0
    let y = 0
    if (s < lados[0]!) {
      x = raio
      y = -reta + s
    } else if ((s -= lados[0]!) < lados[1]!) {
      const a = s / raio
      x = Math.cos(a) * raio
      y = reta + Math.sin(a) * raio
    } else if ((s -= lados[1]!) < lados[2]!) {
      x = -raio
      y = reta - s
    } else {
      s -= lados[2]!
      const a = Math.PI + s / raio
      x = Math.cos(a) * raio
      y = -reta + Math.sin(a) * raio
    }
    const t = topo(x)
    const b = baixo(x)
    // SOFT maximum and minimum instead of a hard cut: where the eyelid meets the
    // outline the corner is rounded, with radius ~ CANTO/2.
    if (temPalpebra) y = maxSuave(y, t, canto)
    if (temSorriso) y = minSuave(y, b, canto * 1.4)
    if (t >= b) y = (t + b) / 2
    pts.push({ x, y })
  }
  return pts
}

export const caminhoDoOlho = (f: FormaOlho, lado: -1 | 1) => caminhoFechado(contornoDoOlho(f, lado))

/* ------------------------------------------------------------ projecao */

export interface Projecao {
  /** projected center, as a fraction of R */
  x: number
  y: number
  /** radial compression, 0 to 1 */
  k: number
  /** unit radial direction on screen */
  ux: number
  uy: number
}

/**
 * Takes the mark `(mx, my)` (fraction of the head radius) to the surface of the
 * sphere, turns and projects it. Positive `guinada` looks to the right of the screen;
 * positive `arfagem` looks down, in the direction of SVG's y.
 */
export function projeta(mx: number, my: number, guinada: number, arfagem: number): Projecao {
  const r2 = mx * mx + my * my
  const ajuste = r2 > 1 ? 1 / Math.sqrt(r2) : 1
  const x0 = mx * ajuste
  const y0 = my * ajuste
  const z0 = Math.sqrt(Math.max(0, 1 - x0 * x0 - y0 * y0))

  // yaw around the vertical axis
  const cg = Math.cos(guinada)
  const sg = Math.sin(guinada)
  const x1 = x0 * cg + z0 * sg
  const z1 = z0 * cg - x0 * sg
  // pitch around the horizontal axis (SVG's y grows downward)
  const ca = Math.cos(arfagem)
  const sa = Math.sin(arfagem)
  const y1 = y0 * ca + z1 * sa
  let z = z1 * ca - y0 * sa

  let x = x1
  let y = y1
  if (z < BORDA) {
    // parks at the edge: the eye gets very narrow, but never disappears
    const rho = Math.hypot(x, y) || 1
    const alvo = Math.sqrt(1 - BORDA * BORDA)
    x = (x / rho) * alvo
    y = (y / rho) * alvo
    z = BORDA
  }

  const rho = Math.hypot(x, y)
  const k = clamp((z / (z0 || 1)) ** EXAGERO, MINIMO, 1)
  return {
    x: x * CABECA,
    y: y * CABECA,
    k,
    ux: rho > 1e-6 ? x / rho : 1,
    uy: rho > 1e-6 ? y / rho : 0
  }
}

/** The matrix that shrinks by `k` in direction `(ux, uy)` and preserves the perpendicular. */
export function compressao(p: Projecao): Matriz {
  const e = p.k - 1
  return [1 + e * p.ux * p.ux, e * p.ux * p.uy, e * p.ux * p.uy, 1 + e * p.uy * p.uy, 0, 0]
}

/**
 * Final matrix of an eye, in the body frame (before the body pose).
 * `abertura` is the blink closing: 1 open, near 0 closed.
 */
export function matrizDoOlho(
  f: FormaOlho,
  lado: -1 | 1,
  guinada: number,
  arfagem: number,
  abertura: number
): Matriz {
  const mx = (lado * AFASTAMENTO + f.dx) / CABECA
  const my = (ALTURA + f.dy) / CABECA
  const p = projeta(mx, my, guinada, arfagem)
  // the blink closes a little below the center, like an eyelid coming down
  const eixo = Math.max(f.h, f.w) * R * 0.18
  let m = translada(p.x * R, p.y * R)
  m = multiplica(m, compressao(p))
  m = multiplica(m, gira(lado * f.inclina))
  m = multiplica(m, escala(f.tamanho))
  m = multiplica(m, translada(0, eixo))
  m = multiplica(m, escala(1, Math.max(0.06, abertura)))
  m = multiplica(m, translada(0, -eixo))
  return m
}

export { identidade }
