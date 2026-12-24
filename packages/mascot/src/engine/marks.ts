/**
 * The marks: everything the Broto draws besides the body and the eyes (rings,
 * little dots, the "!", the "Z"s, little stars, the orbit). Coordinates in the viewBox,
 * relative to the center of the body: the drawing follows the body when it jumps.
 */
import { openPath, closedPath, n, R, TAU, type Point } from './base'

/** Colors by role; the renderer swaps in the right tone of the chosen color. */
export type Color = 'corpo' | 'olho' | 'claro' | 'lilas' | 'aviso' | 'alerta'

export type Mark =
  | { k: 'anel'; cx: number; cy: number; r: number; w: number; a: number; cor: Color }
  | { k: 'traco'; d: string; w: number; a: number; cor: Color }
  | { k: 'forma'; d: string; a: number; cor: Color }
  | { k: 'ponto'; cx: number; cy: number; r: number; a: number; cor: Color; borda?: boolean }

/** Takes points drawn in units of 1 to their place: center, size and turn. */
function place(pts: Point[], x: number, y: number, s: number, degrees = 0): Point[] {
  const r = (degrees * Math.PI) / 180
  const c = Math.cos(r)
  const si = Math.sin(r)
  return pts.map((p) => ({ x: x + (p.x * c - p.y * si) * s, y: y + (p.x * si + p.y * c) * s }))
}

const polyline = (pts: Point[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join('')

/** The Z of those who sleep, as a single stroke. */
export function ze(x: number, y: number, s: number, a: number, degrees = -8): Mark {
  const pts = place(
    [
      { x: -0.5, y: -0.5 },
      { x: 0.5, y: -0.5 },
      { x: -0.5, y: 0.5 },
      { x: 0.5, y: 0.5 }
    ],
    x,
    y,
    s,
    degrees
  )
  return { k: 'traco', d: polyline(pts), w: s * 0.22, a, cor: 'olho' }
}

/** The exclamation mark: a bar and a dot. */
export function exclamation(x: number, y: number, s: number, a: number, degrees: number): Mark[] {
  const bar = place(
    [
      { x: 0, y: -0.6 },
      { x: 0, y: 0.18 }
    ],
    x,
    y,
    s,
    degrees
  )
  const point = place([{ x: 0, y: 0.56 }], x, y, s, degrees)[0]!
  return [
    { k: 'traco', d: polyline(bar), w: s * 0.3, a, cor: 'alerta' },
    { k: 'ponto', cx: point.x, cy: point.y, r: s * 0.16, a, cor: 'alerta' }
  ]
}

/** Four-pointed star, for celebrating. */
export function star(x: number, y: number, s: number, a: number, degrees = 0): Mark {
  const pts: Point[] = []
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 1 : 0.28
    const angle = (i / 8) * TAU - Math.PI / 2
    pts.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r })
  }
  return { k: 'forma', d: closedPath(place(pts, x, y, s, degrees), 0.05), a, cor: 'claro' }
}

/** Sweat drop, tip pointing up. */
export function drop(x: number, y: number, s: number, a: number): Mark {
  const pts: Point[] = []
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * TAU
    // circle at the bottom pulled to a tip at the top
    const pull = Math.max(0, -Math.sin(t)) ** 3
    pts.push({ x: Math.cos(t) * 0.5 * (1 - pull * 0.85), y: Math.sin(t) * 0.5 - pull * 0.55 })
  }
  return { k: 'forma', d: closedPath(place(pts, x, y, s)), a, cor: 'claro' }
}

export interface Orbit {
  /** radii of the ellipse, as a fraction of R */
  rx: number
  ry: number
  /** tilt of the ellipse, in degrees */
  inclina: number
}

/**
 * An arc running on an orbit around the body, cut into front and back pieces:
 * the back one is drawn before the body and disappears behind it.
 * `cabeca` is the angle of the tip, `comprimento` how much arc it drags.
 */
export function orbitArc(
  o: Orbit,
  head: number,
  length: number,
  width: number,
  color: Color
): { atras: Mark[]; frente: Mark[] } {
  const inc = (o.inclina * Math.PI) / 180
  const ci = Math.cos(inc)
  const si = Math.sin(inc)
  const inIn = (th: number) => {
    const x = Math.cos(th) * o.rx * R
    const y = Math.sin(th) * o.ry * R
    return { x: x * ci - y * si, y: x * si + y * ci, frente: Math.sin(th) > 0 }
  }
  const behind: Mark[] = []
  const front: Mark[] = []
  // three stretches with increasing opacity: the trail fades toward the back
  const snippets = 3
  const steps = 8
  for (let k = 0; k < snippets; k++) {
    const a0 = head - length * (1 - k / snippets)
    const a1 = head - length * (1 - (k + 1) / snippets)
    let side: boolean | null = null
    let pts: Point[] = []
    const close = () => {
      if (pts.length > 1) {
        const m: Mark = { k: 'traco', d: openPath(pts), w: width * R, a: 0.3 + 0.7 * ((k + 1) / snippets), cor: color }
        ;(side ? front : behind).push(m)
      }
    }
    for (let i = 0; i <= steps; i++) {
      const p = inIn(a0 + ((a1 - a0) * i) / steps)
      if (side !== null && p.frente !== side) {
        pts.push({ x: p.x, y: p.y })
        close()
        pts = []
      }
      side = p.frente
      pts.push({ x: p.x, y: p.y })
    }
    close()
  }
  const tip = inIn(head)
  ;(tip.frente ? front : behind).push({ k: 'ponto', cx: tip.x, cy: tip.y, r: width * R * 1.05, a: 1, cor: color })
  return { atras: behind, frente: front }
}
