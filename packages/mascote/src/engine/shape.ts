/**
 * The Broto shape: a six-petal flower, described as a radius per angle.
 *
 * It is not a union of circles or a polygon: it is a closed function,
 * `raio(θ) = BASE + AMPLITUDE · c^AGUDEZA`, with `c` going from 0 (valley) to 1 (petal
 * tip). An exponent below 1 widens the tip and thins the valley, which is what
 * makes the flower read as round petals instead of a wavy star.
 */
import { closedPath, clamp, R, TAU, type Point } from './base'

export const PETALS = 6
/** radius of the valley between two petals, as a fraction of R */
export const BASE = 0.9
/** how far the petal tip goes beyond the valley */
export const AMPLITUDE = 0.16
/** < 1: wide tip, narrow valley */
export const SHARPNESS = 0.7
/** points sampled on the outline; the smooth path goes through all of them */
const SAMPLES = 96

/** Body pose at an instant: everything the engine can move on it. */
export interface PoseBody {
  /** offset, as a fraction of R */
  x: number
  y: number
  /** stretch and squash: sx < 1 and sy > 1 stretches upward */
  sx: number
  sy: number
  /** rotation of the whole body, in degrees */
  rot: number
  /** multiplier of the petal amplitude: 1 = normal flower, 0 = disc */
  petala: number
  /** rotation of the petal drawing only, in degrees (the body does not turn) */
  giroPetala: number
  /** opacity of the body */
  alpha: number
}

export const REST_BODY: PoseBody = {
  x: 0,
  y: 0,
  sx: 1,
  sy: 1,
  rot: 0,
  petala: 1,
  giroPetala: 0,
  alpha: 1
}

/**
 * Radius of the flower at angle `θ` (radians, 0 = right, SVG direction). One petal
 * is always at the top: `θ = -π/2`.
 */
export function flowerRadius(theta: number, petal = 1, petalSpin = 0): number {
  const phase = theta + Math.PI / 2 - (petalSpin * Math.PI) / 180
  const c = clamp((1 + Math.cos(PETALS * phase)) / 2)
  // with no petals, the disc stays at the flower's mean radius, not the valley's
  return BASE + AMPLITUDE * (petal * c ** SHARPNESS + (1 - petal) * 0.55)
}

/**
 * Outline of the body in viewBox units, with the pose already applied. The 3D turn
 * comes in as `achata` (horizontal narrowing) and `desloca` (center), computed
 * by the engine from the gaze.
 */
export function outline(p: PoseBody, flatten = 0, shift: Point = { x: 0, y: 0 }): Point[] {
  const pts: Point[] = []
  const rot = (p.rot * Math.PI) / 180
  const cr = Math.cos(rot)
  const sr = Math.sin(rot)
  const sx = p.sx * (1 - flatten)
  for (let i = 0; i < SAMPLES; i++) {
    const th = (i / SAMPLES) * TAU
    const r = flowerRadius(th, p.petala, p.giroPetala) * R
    const x = Math.cos(th) * r * sx
    const y = Math.sin(th) * r * p.sy
    pts.push({
      x: x * cr - y * sr + p.x * R + shift.x,
      y: x * sr + y * cr + p.y * R + shift.y
    })
  }
  return pts
}

export const bodyPath = (pts: Point[]) => closedPath(pts)

export function mixBody(a: PoseBody, b: PoseBody, t: number): PoseBody {
  const l = (k: keyof PoseBody) => a[k] + (b[k] - a[k]) * t
  return {
    x: l('x'),
    y: l('y'),
    sx: l('sx'),
    sy: l('sy'),
    rot: l('rot'),
    petala: l('petala'),
    giroPetala: l('giroPetala'),
    alpha: l('alpha')
  }
}
