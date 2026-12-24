export const FORMAS_DE_ICONE = [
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
export type FormaDeIcone = (typeof FORMAS_DE_ICONE)[number]

export const CORES_DE_ICONE = [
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
export type CorDeIcone = (typeof CORES_DE_ICONE)[number]

export interface IconeLiso {
  forma: FormaDeIcone
  cor: CorDeIcone
}

export const FORMAS_DE_WORKSPACE = FORMAS_DE_ICONE.slice(1) as [
  Exclude<FormaDeIcone, 'mascote'>,
  ...Exclude<FormaDeIcone, 'mascote'>[],
]

export const codigoDoIcone = (i: IconeLiso) => `icone:${i.forma}:${i.cor}`

export function leIcone(codigo: string | null | undefined): IconeLiso | null {
  const [tipo, forma = '', cor = ''] = codigo?.split(':') ?? []
  if (tipo !== 'icone') return null
  if (!(FORMAS_DE_ICONE as readonly string[]).includes(forma)) return null
  if (!(CORES_DE_ICONE as readonly string[]).includes(cor)) return null
  return { forma: forma as FormaDeIcone, cor: cor as CorDeIcone }
}

export const simboloDeWorkspaceValido = (codigo: string) => {
  const i = leIcone(codigo)
  return !!i && i.forma !== 'mascote'
}

const itemNaFracao = <T>(lista: readonly [T, ...T[]], n: number): T =>
  lista[Math.floor(n * lista.length) % lista.length] ?? lista[0]

export const simboloAleatorio = (sorteio: () => number = Math.random) =>
  codigoDoIcone({
    forma: itemNaFracao(FORMAS_DE_WORKSPACE, sorteio()),
    cor: itemNaFracao(CORES_DE_ICONE, sorteio()),
  })

const hashFnv1a = (texto: string) => {
  let h = 0x811c9dc5
  for (const ch of texto) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0
  return h
}

export function simboloDoId(id: string): IconeLiso {
  const h = hashFnv1a(id)
  const forma = (h % FORMAS_DE_WORKSPACE.length) / FORMAS_DE_WORKSPACE.length
  const cor = (Math.floor(h / FORMAS_DE_WORKSPACE.length) % CORES_DE_ICONE.length) / CORES_DE_ICONE.length
  return { forma: itemNaFracao(FORMAS_DE_WORKSPACE, forma), cor: itemNaFracao(CORES_DE_ICONE, cor) }
}
