/**
 * The Broto shape: a six-petal flower, described as a radius per angle.
 *
 * It is not a union of circles or a polygon: it is a closed function,
 * `raio(θ) = BASE + AMPLITUDE · c^AGUDEZA`, with `c` going from 0 (valley) to 1 (petal
 * tip). An exponent below 1 widens the tip and thins the valley, which is what
 * makes the flower read as round petals instead of a wavy star.
 */
import { caminhoFechado, clamp, R, TAU, type Ponto } from './base'

export const PETALAS = 6
/** radius of the valley between two petals, as a fraction of R */
export const BASE = 0.9
/** how far the petal tip goes beyond the valley */
export const AMPLITUDE = 0.16
/** < 1: wide tip, narrow valley */
export const AGUDEZA = 0.7
/** points sampled on the outline; the smooth path goes through all of them */
const AMOSTRAS = 96

/** Body pose at an instant: everything the engine can move on it. */
export interface PoseCorpo {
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

export const CORPO_REPOUSO: PoseCorpo = {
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
export function raioDaFlor(theta: number, petala = 1, giroPetala = 0): number {
  const fase = theta + Math.PI / 2 - (giroPetala * Math.PI) / 180
  const c = clamp((1 + Math.cos(PETALAS * fase)) / 2)
  // with no petals, the disc stays at the flower's mean radius, not the valley's
  return BASE + AMPLITUDE * (petala * c ** AGUDEZA + (1 - petala) * 0.55)
}

/**
 * Outline of the body in viewBox units, with the pose already applied. The 3D turn
 * comes in as `achata` (horizontal narrowing) and `desloca` (center), computed
 * by the engine from the gaze.
 */
export function contorno(p: PoseCorpo, achata = 0, desloca: Ponto = { x: 0, y: 0 }): Ponto[] {
  const pts: Ponto[] = []
  const rot = (p.rot * Math.PI) / 180
  const cr = Math.cos(rot)
  const sr = Math.sin(rot)
  const sx = p.sx * (1 - achata)
  for (let i = 0; i < AMOSTRAS; i++) {
    const th = (i / AMOSTRAS) * TAU
    const r = raioDaFlor(th, p.petala, p.giroPetala) * R
    const x = Math.cos(th) * r * sx
    const y = Math.sin(th) * r * p.sy
    pts.push({
      x: x * cr - y * sr + p.x * R + desloca.x,
      y: x * sr + y * cr + p.y * R + desloca.y
    })
  }
  return pts
}

export const caminhoDoCorpo = (pts: Ponto[]) => caminhoFechado(pts)

export function misturaCorpo(a: PoseCorpo, b: PoseCorpo, t: number): PoseCorpo {
  const l = (k: keyof PoseCorpo) => a[k] + (b[k] - a[k]) * t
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
