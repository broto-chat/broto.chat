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
  closedPath,
  clamp,
  scale,
  rotate,
  identity,
  lerp,
  multiply,
  R,
  translate,
  type Matrix,
  type Point
} from './base'

/** Radius of the head sphere, as a fraction of R. Smaller than the body, so the eye does not stick out. */
export const HEAD = 0.93
/** Half the distance between the eyes at rest, as a fraction of R. */
export const OFFSET = 0.235
/** Height of the eyes at rest (negative = above the center). */
export const HEIGHT = -0.04
/** Minimum depth: the eye stops at the edge instead of going behind the head. */
export const EDGE = 0.3
/** Compression exponent: > 1 makes the narrowing more visible. */
export const EXAGGERATION = 1.6
/** Minimum width a side eye keeps, as a fraction of the width at rest. */
export const MINIMUM = 0.28
/** Maximum yaw and pitch, in radians. */
export const MAX_YAW = 0.6
export const MAX_PITCH = 0.42

/** Shape of an eye, independent of where it is. Measures as a fraction of R. */
export interface EyeShape {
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

export const REST_EYE: EyeShape = {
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
export type EyePair = [EyeShape, EyeShape]

/** Builds a symmetric pair, with optional adjustments on one side only. */
export function pair(
  base: Partial<EyeShape> = {},
  left: Partial<EyeShape> = {},
  right: Partial<EyeShape> = {}
): EyePair {
  return [
    { ...REST_EYE, ...base, ...left },
    { ...REST_EYE, ...base, ...right }
  ]
}

export function mixEye(a: EyeShape, b: EyeShape, t: number): EyeShape {
  const out = { ...a }
  for (const k of Object.keys(a) as (keyof EyeShape)[]) out[k] = lerp(a[k], b[k], t)
  return out
}

export const mixPair = (a: EyePair, b: EyePair, t: number): EyePair => [
  mixEye(a[0], b[0], t),
  mixEye(a[1], b[1], t)
]

/* ------------------------------------------------------------ contorno */

const SAMPLES = 96
/** width of the cut transition, as a fraction of the eye width: rounds the corners */
const CORNER = 0.3

/** max(a, b) with the corner rounded over a band of width `k` */
const maxSmooth = (a: number, b: number, k: number) => (a + b + Math.sqrt((a - b) ** 2 + k * k)) / 2
const minSmooth = (a: number, b: number, k: number) => (a + b - Math.sqrt((a - b) ** 2 + k * k)) / 2

/**
 * Outline of the eye in local coordinates (center at the origin, viewBox units),
 * with the eyelids already applied. `lado` is -1 for the left eye and +1 for the
 * right: it decides which corner is the inner one.
 */
export function eyeOutline(f: EyeShape, side: -1 | 1): Point[] {
  const w = f.w * R
  // the happy eye shrinks a little: an arch that is too high becomes a horseshoe
  const h = Math.max(f.h * (1 - 0.15 * f.sorriso), f.w) * R
  const radius = w / 2
  const straight = h / 2 - radius
  // perimeter of the standing capsule: two straight lines and two half turns
  const sides = [straight * 2, Math.PI * radius, straight * 2, Math.PI * radius]
  const total = sides.reduce((a, b) => a + b, 0)

  const angle = (f.palpebraAng * Math.PI) / 180
  // the eyelid lightly follows the eye curve (rises a little in the middle), never a ruler
  const top = (x: number) =>
    -h / 2 + f.palpebra * h + Math.tan(angle) * x * -side - Math.min(1, f.palpebra * 6) * w * 0.07 * (1 - ((2 * x) / w) ** 2)
  // The lower edge follows the upper curve, at a thickness that the smile
  // reduces: the eye becomes an arc of equal thickness, without "legs" at the ends.
  const thickness = h - f.sorriso * (h - 0.34 * w)
  // The lower arc uses a circle 25% wider than the capsule: it meets the
  // sides at an open angle, and the tip of the happy eye is round, not needle-like.
  const wide = radius * 1.25
  const low = (x: number) =>
    Math.min(h / 2, -straight - Math.sqrt(Math.max(0, wide * wide - x * x)) + (wide - radius) + thickness)

  // with no eyelid or smile, the outline stays intact (the soft maximum
  // would flatten the top of a neutral eye)
  const hasEyelid = f.palpebra > 0.005 || Math.abs(f.palpebraAng) > 0.5
  const hasSmile = f.sorriso > 0.005
  const corner = w * CORNER

  const pts: Point[] = []
  for (let i = 0; i < SAMPLES; i++) {
    let s = (i / SAMPLES) * total
    let x = 0
    let y = 0
    if (s < sides[0]!) {
      x = radius
      y = -straight + s
    } else if ((s -= sides[0]!) < sides[1]!) {
      const a = s / radius
      x = Math.cos(a) * radius
      y = straight + Math.sin(a) * radius
    } else if ((s -= sides[1]!) < sides[2]!) {
      x = -radius
      y = straight - s
    } else {
      s -= sides[2]!
      const a = Math.PI + s / radius
      x = Math.cos(a) * radius
      y = -straight + Math.sin(a) * radius
    }
    const t = top(x)
    const b = low(x)
    // SOFT maximum and minimum instead of a hard cut: where the eyelid meets the
    // outline the corner is rounded, with radius ~ CANTO/2.
    if (hasEyelid) y = maxSmooth(y, t, corner)
    if (hasSmile) y = minSmooth(y, b, corner * 1.4)
    if (t >= b) y = (t + b) / 2
    pts.push({ x, y })
  }
  return pts
}

export const eyePath = (f: EyeShape, side: -1 | 1) => closedPath(eyeOutline(f, side))

/* ------------------------------------------------------------ projecao */

export interface Projection {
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
export function project(mx: number, my: number, yaw: number, pitch: number): Projection {
  const r2 = mx * mx + my * my
  const adjustment = r2 > 1 ? 1 / Math.sqrt(r2) : 1
  const x0 = mx * adjustment
  const y0 = my * adjustment
  const z0 = Math.sqrt(Math.max(0, 1 - x0 * x0 - y0 * y0))

  // yaw around the vertical axis
  const cg = Math.cos(yaw)
  const sg = Math.sin(yaw)
  const x1 = x0 * cg + z0 * sg
  const z1 = z0 * cg - x0 * sg
  // pitch around the horizontal axis (SVG's y grows downward)
  const ca = Math.cos(pitch)
  const sa = Math.sin(pitch)
  const y1 = y0 * ca + z1 * sa
  let z = z1 * ca - y0 * sa

  let x = x1
  let y = y1
  if (z < EDGE) {
    // parks at the edge: the eye gets very narrow, but never disappears
    const rho = Math.hypot(x, y) || 1
    const target = Math.sqrt(1 - EDGE * EDGE)
    x = (x / rho) * target
    y = (y / rho) * target
    z = EDGE
  }

  const rho = Math.hypot(x, y)
  const k = clamp((z / (z0 || 1)) ** EXAGGERATION, MINIMUM, 1)
  return {
    x: x * HEAD,
    y: y * HEAD,
    k,
    ux: rho > 1e-6 ? x / rho : 1,
    uy: rho > 1e-6 ? y / rho : 0
  }
}

/** The matrix that shrinks by `k` in direction `(ux, uy)` and preserves the perpendicular. */
export function compression(p: Projection): Matrix {
  const e = p.k - 1
  return [1 + e * p.ux * p.ux, e * p.ux * p.uy, e * p.ux * p.uy, 1 + e * p.uy * p.uy, 0, 0]
}

/**
 * Final matrix of an eye, in the body frame (before the body pose).
 * `abertura` is the blink closing: 1 open, near 0 closed.
 */
export function eyeMatrix(
  f: EyeShape,
  side: -1 | 1,
  yaw: number,
  pitch: number,
  opening: number
): Matrix {
  const mx = (side * OFFSET + f.dx) / HEAD
  const my = (HEIGHT + f.dy) / HEAD
  const p = project(mx, my, yaw, pitch)
  // the blink closes a little below the center, like an eyelid coming down
  const axis = Math.max(f.h, f.w) * R * 0.18
  let m = translate(p.x * R, p.y * R)
  m = multiply(m, compression(p))
  m = multiply(m, rotate(side * f.inclina))
  m = multiply(m, scale(f.tamanho))
  m = multiply(m, translate(0, axis))
  m = multiply(m, scale(1, Math.max(0.06, opening)))
  m = multiply(m, translate(0, -axis))
  return m
}

export { identity as identidade }
