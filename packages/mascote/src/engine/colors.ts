/**
 * Broto colors and the tones derived from each one. The body is glass: the chosen
 * color becomes a gradient (light on top, depth at the bottom), a shadow and the
 * navy blue of the eyes.
 */
import { mixHex } from './base'

export type ColorId =
  | 'ouro'
  | 'bleu'
  | 'vert'
  | 'violet'
  | 'orange'
  | 'ambre'
  | 'rose'
  | 'turquoise'
  | 'rouge'
  | 'brun'
  | 'gris'
  | 'creme'
  | 'encre'

export interface BotColor {
  id: ColorId
  hex: string
  /**
   * Warm tones: brown eyes and glass that darkens to amber. Without this the
   * yellow inherits the blue background of the other colors and the edges turn greenish.
   */
  quente?: boolean
}

export const COLORS: BotColor[] = [
  { id: 'ouro', hex: '#f2c94c', quente: true },
  { id: 'bleu', hex: '#7db9ea' },
  { id: 'vert', hex: '#7fd4b4' },
  { id: 'violet', hex: '#b39deb' },
  { id: 'orange', hex: '#f3b48c' },
  { id: 'ambre', hex: '#f0d56a', quente: true },
  { id: 'rose', hex: '#ee9dbb' },
  { id: 'turquoise', hex: '#6fc3de' },
  { id: 'rouge', hex: '#f08a8a' },
  { id: 'brun', hex: '#c9a27e' },
  { id: 'gris', hex: '#b8c2cc' },
  { id: 'creme', hex: '#eef2f6' },
  { id: 'encre', hex: '#3a4a66' }
]

export const COLOR_BY_ID = new Map<string, BotColor>(COLORS.map((c) => [c.id, c]))
/** The Broto is golden yellow: yellow, the flower also reads as a little star. */
export const DEFAULT_COLOR: ColorId = 'ouro'

/** Fixed colors of the marks, the same in any body color. */
export const LILAC = '#b39deb'
export const NOTICE = '#2f8fe8'
export const ALERT = '#f0805e'

export interface Tones {
  corpo: string
  luz: string
  fundo: string
  sombra: string
  olho: string
  olhoTopo: string
  olhoBase: string
}

/** Eyes and shadows of the warm colors. */
const HOT_EYE = '#4a3320'
const HOT_BACKGROUND = '#c9850f'
const HOT_SHADOW = '#8a5512'

export function tones(hex: string, hot = false): Tones {
  const eye = hot ? HOT_EYE : hex === '#7db9ea' ? '#1f3d66' : mixHex(hex, '#0b1530', 0.74)
  return {
    corpo: hex,
    luz: mixHex(hex, '#ffffff', hot ? 0.45 : 0.38),
    fundo: mixHex(hex, hot ? HOT_BACKGROUND : '#1c4f8f', hot ? 0.3 : 0.22),
    sombra: mixHex(hex, hot ? HOT_SHADOW : '#123a73', 0.55),
    olho: eye,
    olhoTopo: mixHex(eye, '#ffffff', 0.12),
    olhoBase: mixHex(eye, '#000000', 0.12)
  }
}

/** A single shape: the flower. Kept as a catalog for the interface and the file names. */
export type ShapeId = 'flor'
export const SHAPES: { id: ShapeId }[] = [{ id: 'flor' }]
export const DEFAULT_SHAPE: ShapeId = 'flor'
export const SHAPE_BY_ID = {
  get: (_id: string) => SHAPES[0]!,
  has: (id: string) => id === 'flor'
}

export { mixHex as mixHex }
