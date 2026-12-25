export type EstiloTexto =
  | 'tituloGrande'
  | 'titulo1'
  | 'titulo2'
  | 'titulo3'
  | 'destaque'
  | 'corpo'
  | 'chamada'
  | 'subtitulo'
  | 'nota'
  | 'legenda'
  | 'nomeConversa'
  | 'detalheConversa'
  | 'horaConversa'
  | 'nomeFixado'
  | 'mensagem'

export interface Measure {
  fontSize: number
  lineHeight: number
  fontWeight: '400' | '500' | '600' | '700'
  letterSpacing?: number
}

const m = (fontSize: number, lineHeight: number, fontWeight: Measure['fontWeight'] = '400'): Measure => ({
  fontSize,
  lineHeight,
  fontWeight,
})

export const IPHONE: Record<EstiloTexto, Measure> = {
  tituloGrande: { ...m(34, 40, '700'), letterSpacing: -0.68 },
  titulo1: m(28, 34, '700'),
  titulo2: m(22, 28, '700'),
  titulo3: m(20, 25, '600'),
  destaque: m(17, 22, '600'),
  corpo: m(17, 22),
  chamada: m(16, 21),
  subtitulo: m(15, 20),
  nota: m(13, 18),
  legenda: m(12, 16),
  nomeConversa: m(17.5, 23, '600'),
  detalheConversa: m(15.5, 21),
  horaConversa: m(14, 19),
  nomeFixado: m(13.5, 17, '500'),
  mensagem: m(16, 22),
}

export const ANDROID: Record<EstiloTexto, Measure> = {
  tituloGrande: m(28, 36, '700'),
  titulo1: m(28, 36),
  titulo2: m(22, 28),
  titulo3: m(22, 28),
  destaque: { ...m(16, 24, '500'), letterSpacing: 0.15 },
  corpo: { ...m(16, 24), letterSpacing: 0.5 },
  chamada: { ...m(16, 24), letterSpacing: 0.5 },
  subtitulo: { ...m(14, 20), letterSpacing: 0.25 },
  nota: { ...m(12, 16), letterSpacing: 0.4 },
  legenda: { ...m(12, 16), letterSpacing: 0.4 },
  nomeConversa: m(17, 23, '500'),
  detalheConversa: m(15, 21),
  horaConversa: m(13.5, 19),
  nomeFixado: m(13, 17, '500'),
  mensagem: m(16, 22),
}

export function measureOf(
  style: EstiloTexto,
  only: 'ios' | 'android' | string,
  weight?: Measure['fontWeight'],
): Measure {
  const base = only === 'android' ? ANDROID[style] : IPHONE[style]
  const p = weight ?? base.fontWeight
  return { ...base, fontWeight: only === 'android' && p === '600' ? '500' : p }
}
