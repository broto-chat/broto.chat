/**
 * Broto accessories: 3D hats on top of the flower (Christmas beanie and witch hat).
 *
 * Each hat is its own 3D model (src/chapeu3d/), drawn live by the
 * interface. The engine does not know the 3D: it only knows where the hat sits, its
 * size, its fit and the geometry measures (src/motor/chapeus3d.ts, generated
 * by `pnpm chapeus`). With that it decides, on each
 * frame, the hat matrix and which pictures to show.
 *
 * The hat frame has its origin at the point where it sits, x to the right and
 * y down, at the same scale as the body (R = 100).
 */
import { MEDIDAS_CHAPEU } from './chapeus3d'

export type AcessorioId = 'nenhum' | 'natal' | 'bruxa'

export interface AcessorioDef {
  id: AcessorioId
  /**
   * Where the hat sits, as a fraction of the radius of the flower's top: less than 1 sinks the
   * hat into the top petal, which stays hidden by it.
   */
  assento: number
  /** how much the hat follows the head turn (0 to 1) */
  giro: number
  /** size of the hat on the body */
  escala: number
  /** own tilt, in degrees (positive = clockwise), and lateral offset, in units */
  inclinacao: number
  dx: number
}

/**
 * The fit of each hat. The beanie comes down to just above the eyes and hugs the
 * head: the band covers the width of the flower at that height. The witch hat sits
 * higher, with the wide brim extending past the head on both sides.
 */
export const ACESSORIOS: AcessorioDef[] = [
  { id: 'nenhum', assento: 0, giro: 0, escala: 1, inclinacao: 0, dx: 0 },
  { id: 'natal', assento: 0.47, giro: 1, escala: 1, inclinacao: -3, dx: -2 },
  { id: 'bruxa', assento: 0.72, giro: 1, escala: 0.9, inclinacao: -3, dx: -2 }
]

export const ACESSORIO_BY_ID = new Map<string, AcessorioDef>(ACESSORIOS.map((a) => [a.id, a]))
export const DEFAULT_ACESSORIO: AcessorioId = 'nenhum'

/** Measures of a hat's geometry (base, top, half base width, width, outline), already at the fit scale. */
export function medidasDe(id: string) {
  const def = ACESSORIO_BY_ID.get(id)
  const m = MEDIDAS_CHAPEU[id]
  if (!def || !m) return null
  const k = def.escala
  return {
    fundo: m.fundo * k,
    topo: m.topo * k,
    meiaLargura: m.meiaLargura * k,
    largura: m.largura * k,
    colunasBase: m.colunasBase.map((x) => x * k),
    basePorVista: m.basePorVista.map((y) => (y <= -999 ? y : y * k)),
    contorno: m.contorno.map(([x, y]) => [x * k, y * k] as [number, number])
  }
}

/**
 * Hat ceiling: how far the drawing may rise above the center of the body, in
 * viewBox units. It goes past the viewBox (158) on purpose: the hat sticks out above
 * the frame, the `<svg>` lets it overflow and the export raises the frame up to here.
 * A test guarantees that no hat goes past this in any action.
 */
export const TETO_CHAPEU = 214
