/**
 * The marks: everything the Broto draws besides the body and the eyes (rings,
 * little dots, the "!", the "Z"s, little stars, the orbit). Coordinates in the viewBox,
 * relative to the center of the body: the drawing follows the body when it jumps.
 */
import { caminhoAberto, caminhoFechado, n, R, TAU, type Ponto } from './base'

/** Colors by role; the renderer swaps in the right tone of the chosen color. */
export type Cor = 'corpo' | 'olho' | 'claro' | 'lilas' | 'aviso' | 'alerta'

export type Marca =
  | { k: 'anel'; cx: number; cy: number; r: number; w: number; a: number; cor: Cor }
  | { k: 'traco'; d: string; w: number; a: number; cor: Cor }
  | { k: 'forma'; d: string; a: number; cor: Cor }
  | { k: 'ponto'; cx: number; cy: number; r: number; a: number; cor: Cor; borda?: boolean }

/** Takes points drawn in units of 1 to their place: center, size and turn. */
function coloca(pts: Ponto[], x: number, y: number, s: number, graus = 0): Ponto[] {
  const r = (graus * Math.PI) / 180
  const c = Math.cos(r)
  const si = Math.sin(r)
  return pts.map((p) => ({ x: x + (p.x * c - p.y * si) * s, y: y + (p.x * si + p.y * c) * s }))
}

const polilinha = (pts: Ponto[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join('')

/** The Z of those who sleep, as a single stroke. */
export function ze(x: number, y: number, s: number, a: number, graus = -8): Marca {
  const pts = coloca(
    [
      { x: -0.5, y: -0.5 },
      { x: 0.5, y: -0.5 },
      { x: -0.5, y: 0.5 },
      { x: 0.5, y: 0.5 }
    ],
    x,
    y,
    s,
    graus
  )
  return { k: 'traco', d: polilinha(pts), w: s * 0.22, a, cor: 'olho' }
}

/** The exclamation mark: a bar and a dot. */
export function exclamacao(x: number, y: number, s: number, a: number, graus: number): Marca[] {
  const barra = coloca(
    [
      { x: 0, y: -0.6 },
      { x: 0, y: 0.18 }
    ],
    x,
    y,
    s,
    graus
  )
  const ponto = coloca([{ x: 0, y: 0.56 }], x, y, s, graus)[0]!
  return [
    { k: 'traco', d: polilinha(barra), w: s * 0.3, a, cor: 'alerta' },
    { k: 'ponto', cx: ponto.x, cy: ponto.y, r: s * 0.16, a, cor: 'alerta' }
  ]
}

/** Four-pointed star, for celebrating. */
export function estrela(x: number, y: number, s: number, a: number, graus = 0): Marca {
  const pts: Ponto[] = []
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 1 : 0.28
    const ang = (i / 8) * TAU - Math.PI / 2
    pts.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r })
  }
  return { k: 'forma', d: caminhoFechado(coloca(pts, x, y, s, graus), 0.05), a, cor: 'claro' }
}

/** Sweat drop, tip pointing up. */
export function gota(x: number, y: number, s: number, a: number): Marca {
  const pts: Ponto[] = []
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * TAU
    // circle at the bottom pulled to a tip at the top
    const puxa = Math.max(0, -Math.sin(t)) ** 3
    pts.push({ x: Math.cos(t) * 0.5 * (1 - puxa * 0.85), y: Math.sin(t) * 0.5 - puxa * 0.55 })
  }
  return { k: 'forma', d: caminhoFechado(coloca(pts, x, y, s)), a, cor: 'claro' }
}

export interface Orbita {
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
export function arcoEmOrbita(
  o: Orbita,
  cabeca: number,
  comprimento: number,
  largura: number,
  cor: Cor
): { atras: Marca[]; frente: Marca[] } {
  const inc = (o.inclina * Math.PI) / 180
  const ci = Math.cos(inc)
  const si = Math.sin(inc)
  const em = (th: number) => {
    const x = Math.cos(th) * o.rx * R
    const y = Math.sin(th) * o.ry * R
    return { x: x * ci - y * si, y: x * si + y * ci, frente: Math.sin(th) > 0 }
  }
  const atras: Marca[] = []
  const frente: Marca[] = []
  // three stretches with increasing opacity: the trail fades toward the back
  const trechos = 3
  const passos = 8
  for (let k = 0; k < trechos; k++) {
    const a0 = cabeca - comprimento * (1 - k / trechos)
    const a1 = cabeca - comprimento * (1 - (k + 1) / trechos)
    let lado: boolean | null = null
    let pts: Ponto[] = []
    const fecha = () => {
      if (pts.length > 1) {
        const m: Marca = { k: 'traco', d: caminhoAberto(pts), w: largura * R, a: 0.3 + 0.7 * ((k + 1) / trechos), cor }
        ;(lado ? frente : atras).push(m)
      }
    }
    for (let i = 0; i <= passos; i++) {
      const p = em(a0 + ((a1 - a0) * i) / passos)
      if (lado !== null && p.frente !== lado) {
        pts.push({ x: p.x, y: p.y })
        fecha()
        pts = []
      }
      lado = p.frente
      pts.push({ x: p.x, y: p.y })
    }
    fecha()
  }
  const ponta = em(cabeca)
  ;(ponta.frente ? frente : atras).push({ k: 'ponto', cx: ponta.x, cy: ponta.y, r: largura * R * 1.05, a: 1, cor })
  return { atras, frente }
}
