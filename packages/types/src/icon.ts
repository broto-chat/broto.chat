export const ICON_SHAPES = [
  'mascote',
  'folha',
  'circulo',
  'quadrado',
  'triangulo',
  'losango',
  'hexagono',
  'estrela',
  'coracao',
  'gota',
  'lua',
  'raio',
  'flor',
  'sol',
  'nuvem',
] as const
export type IconShape = (typeof ICON_SHAPES)[number]

export const ICON_COLORS = [
  'vert',
  'bleu',
  'turquoise',
  'violet',
  'rose',
  'rouge',
  'orange',
  'ambre',
  'ouro',
  'brun',
  'gris',
  'encre',
] as const
export type IconColor = (typeof ICON_COLORS)[number]

export interface SmoothIcon {
  forma: IconShape
  cor: IconColor
}

export const WORKSPACE_SHAPES = ICON_SHAPES.slice(1) as [
  Exclude<IconShape, 'mascote'>,
  ...Exclude<IconShape, 'mascote'>[],
]

export const iconCode = (i: SmoothIcon) => `icone:${i.forma}:${i.cor}`

export function readIcon(code: string | null | undefined): SmoothIcon | null {
  const [type, shape = '', color = ''] = code?.split(':') ?? []
  if (type !== 'icone') return null
  if (!(ICON_SHAPES as readonly string[]).includes(shape)) return null
  if (!(ICON_COLORS as readonly string[]).includes(color)) return null
  return { forma: shape as IconShape, cor: color as IconColor }
}

export const validWorkspaceSymbol = (code: string) => {
  const i = readIcon(code)
  return !!i && i.forma !== 'mascote'
}

const fractionItem = <T>(list: readonly [T, ...T[]], n: number): T =>
  list[Math.floor(n * list.length) % list.length] ?? list[0]

export const randomSymbol = (draw: () => number = Math.random) =>
  iconCode({
    forma: fractionItem(WORKSPACE_SHAPES, draw()),
    cor: fractionItem(ICON_COLORS, draw()),
  })

const hashFnv1a = (text: string) => {
  let h = 0x811c9dc5
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0
  return h
}

export function symbolOfId(id: string): SmoothIcon {
  const h = hashFnv1a(id)
  const shape = (h % WORKSPACE_SHAPES.length) / WORKSPACE_SHAPES.length
  const color = (Math.floor(h / WORKSPACE_SHAPES.length) % ICON_COLORS.length) / ICON_COLORS.length
  return { forma: fractionItem(WORKSPACE_SHAPES, shape), cor: fractionItem(ICON_COLORS, color) }
}
