/**
 * Broto engine utilities: frame, math and curves.
 *
 * Nothing here knows Vue or the clock. The whole engine is a function of time,
 * and that is what allows freezing an image, exporting a cycle frame by frame and
 * testing without a browser.
 */

/** Reference radius of the body, in viewBox units. */
export const R = 100
/** Half width of the viewBox: leaves room for rings, orbits and glyphs. */
export const VB = 158

export const TAU = Math.PI * 2

export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** Fractional part, always in [0, 1), including for negatives. */
export const frac = (v: number) => v - Math.floor(v)

export const curvas = {
  linear: (t: number) => t,
  suave: (t: number) => t * t * (3 - 2 * t),
  entrada: (t: number) => t * t * t,
  saida: (t: number) => 1 - (1 - t) ** 3,
  saidaForte: (t: number) => 1 - (1 - t) ** 5,
  vaivem: (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t),
  /** rises and falls once in [0, 1], 0 at the ends */
  arco: (t: number) => Math.sin(Math.PI * clamp(t))
}

/**
 * Deterministic pseudo-random generator (mulberry32). The blink and saccade
 * schedules are drawn once, at module load, with fixed seeds:
 * two Brotos on the same page, or the same Broto exported twice, make
 * exactly the same gestures.
 */
export function sorteio(semente: number) {
  let a = semente >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Rounds to write short, stable SVG paths. */
export const n = (v: number) => +v.toFixed(3)

/** Blends two hexadecimal colors (#rrggbb). */
export function misturaHex(de: string, para: string, t: number): string {
  const a = parseInt(de.slice(1), 16)
  const b = parseInt(para.slice(1), 16)
  const c = (s: number) =>
    Math.round(lerp((a >> s) & 255, (b >> s) & 255, clamp(t)))
      .toString(16)
      .padStart(2, '0')
  return `#${c(16)}${c(8)}${c(0)}`
}

export interface Ponto {
  x: number
  y: number
}

/**
 * Closed smooth path through a list of points (Catmull-Rom converted to
 * cubic Beziers). It is the only way the engine draws curves: body, eyes and
 * orbits all go through here.
 */
export function caminhoFechado(p: Ponto[], tensao = 1 / 6): string {
  const k = p.length
  if (k < 3) return ''
  let d = `M${n(p[0]!.x)} ${n(p[0]!.y)}`
  for (let i = 0; i < k; i++) {
    const p0 = p[(i - 1 + k) % k]!
    const p1 = p[i]!
    const p2 = p[(i + 1) % k]!
    const p3 = p[(i + 2) % k]!
    d +=
      `C${n(p1.x + (p2.x - p0.x) * tensao)} ${n(p1.y + (p2.y - p0.y) * tensao)} ` +
      `${n(p2.x - (p3.x - p1.x) * tensao)} ${n(p2.y - (p3.y - p1.y) * tensao)} ` +
      `${n(p2.x)} ${n(p2.y)}`
  }
  return `${d}Z`
}

/** Open smooth path, for strokes (orbits, curved glyphs). */
export function caminhoAberto(p: Ponto[], tensao = 1 / 6): string {
  const k = p.length
  if (k < 2) return ''
  let d = `M${n(p[0]!.x)} ${n(p[0]!.y)}`
  for (let i = 0; i < k - 1; i++) {
    const p0 = p[Math.max(0, i - 1)]!
    const p1 = p[i]!
    const p2 = p[i + 1]!
    const p3 = p[Math.min(k - 1, i + 2)]!
    d +=
      `C${n(p1.x + (p2.x - p0.x) * tensao)} ${n(p1.y + (p2.y - p0.y) * tensao)} ` +
      `${n(p2.x - (p3.x - p1.x) * tensao)} ${n(p2.y - (p3.y - p1.y) * tensao)} ` +
      `${n(p2.x)} ${n(p2.y)}`
  }
  return d
}

/** 2D affine matrix [a b c d e f], in the order of SVG's `matrix()`. */
export type Matriz = [number, number, number, number, number, number]

export const identidade = (): Matriz => [1, 0, 0, 1, 0, 0]

/** m1 · m2: applies m2 first, then m1. */
export function multiplica(m1: Matriz, m2: Matriz): Matriz {
  const [a1, b1, c1, d1, e1, f1] = m1
  const [a2, b2, c2, d2, e2, f2] = m2
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1
  ]
}

export const translada = (x: number, y: number): Matriz => [1, 0, 0, 1, x, y]
export const escala = (sx: number, sy = sx): Matriz => [sx, 0, 0, sy, 0, 0]
export function gira(graus: number): Matriz {
  const r = (graus * Math.PI) / 180
  const c = Math.cos(r)
  const s = Math.sin(r)
  return [c, s, -s, c, 0, 0]
}

export function aplica(m: Matriz, p: Ponto): Ponto {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }
}

/** Inverse of a 2D affine matrix. */
export function inversa(m: Matriz): Matriz {
  const [a, b, c, d, e, f] = m
  const det = a * d - b * c
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]
}

export const matrizSvg = (m: Matriz) => `matrix(${m.map(n).join(' ')})`
