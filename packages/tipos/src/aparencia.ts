import { sugereNomes } from './gestao'
import { comTextos } from './textosLazy'

export const EXPRESSOES_BROTO = [
  'neutre',
  'attentif',
  'surpris',
  'excite',
  'heureux',
  'hilare',
  'colere',
  'triste',
  'effraye',
  'mefiant',
  'confus',
  'curieux',
  'fier',
  'timide',
  'blase',
  'somnolent',
] as const

const nomesDe = <K extends string>(prefixo: string, chaves: readonly K[]) =>
  comTextos({}, Object.fromEntries(chaves.map((c) => [c, `${prefixo}.${c}`]))) as Record<K, string>

export const NOME_EXPRESSAO: Record<(typeof EXPRESSOES_BROTO)[number], string> = nomesDe(
  'appearance.expression',
  EXPRESSOES_BROTO,
)

export const CORES_BROTO = [
  'ouro',
  'bleu',
  'vert',
  'violet',
  'orange',
  'ambre',
  'rose',
  'turquoise',
  'rouge',
  'brun',
  'gris',
  'creme',
  'encre',
] as const
export type CorBroto = (typeof CORES_BROTO)[number]

export const CHAPEUS_BROTO = ['nenhum', 'natal', 'bruxa'] as const
export type ChapeuBroto = (typeof CHAPEUS_BROTO)[number]

export const NOME_CHAPEU: Record<ChapeuBroto, string> = nomesDe('appearance.hat', CHAPEUS_BROTO)

export const EXPRESSOES_AUTOMATICAS = [
  'neutre',
  'heureux',
  'attentif',
  'curieux',
  'excite',
  'fier',
  'timide',
  'mefiant',
  'blase',
  'somnolent',
] as const

export function expressaoAutomatica(
  usadas: readonly string[],
  aleatorio: () => number = Math.random,
): string {
  const conta = new Map<string, number>(EXPRESSOES_AUTOMATICAS.map((e) => [e, 0]))
  for (const u of usadas) if (conta.has(u)) conta.set(u, (conta.get(u) ?? 0) + 1)
  const menor = Math.min(...conta.values())
  const livres = EXPRESSOES_AUTOMATICAS.filter((e) => conta.get(e) === menor)
  return livres[Math.floor(aleatorio() * livres.length)] ?? 'neutre'
}

export function aparenciaAutomatica(usados: { chapeu: string; cor: string }[]): {
  chapeu: ChapeuBroto
  cor: CorBroto
} {
  const chapeus = CHAPEUS_BROTO.filter((c) => c !== 'nenhum')
  const ocupados = new Set(usados.map((u) => `${u.chapeu}|${u.cor}`))
  for (let k = 0; k < chapeus.length * CORES_BROTO.length; k++) {
    const chapeu = chapeus[k % chapeus.length] as ChapeuBroto
    const cor = CORES_BROTO[
      (Math.floor(k / chapeus.length) + (k % chapeus.length)) % CORES_BROTO.length
    ] as CorBroto
    if (!ocupados.has(`${chapeu}|${cor}`)) return { chapeu, cor }
  }
  return { chapeu: chapeus[0] as ChapeuBroto, cor: CORES_BROTO[0] }
}

export function sorteiaBroto(
  usados: { nome: string; cor: string; chapeu: string; expressao: string }[],
  aleatorio: () => number = Math.random,
  mes: number = new Date().getMonth(),
): { nome: string; cor: CorBroto; chapeu: ChapeuBroto; expressao: string } {
  const nome =
    sugereNomes(
      usados.map((u) => u.nome),
      1,
      aleatorio,
    )[0] ?? 'Novo'
  const conta = new Map<string, number>(CORES_BROTO.map((c) => [c, 0]))
  for (const u of usados) if (conta.has(u.cor)) conta.set(u.cor, (conta.get(u.cor) ?? 0) + 1)
  const menor = Math.min(...conta.values())
  const cores = CORES_BROTO.filter((c) => conta.get(c) === menor)
  const cor = cores[Math.floor(aleatorio() * cores.length)] ?? CORES_BROTO[0]
  const pesos: [ChapeuBroto, number][] = [
    ['nenhum', 4],
    ['natal', mes === 11 ? 4 : 1],
    ['bruxa', mes === 9 ? 4 : 2],
  ]
  let x = aleatorio() * pesos.reduce((s, [, p]) => s + p, 0)
  let chapeu: ChapeuBroto = 'nenhum'
  for (const [c, p] of pesos) {
    x -= p
    if (x < 0) {
      chapeu = c
      break
    }
  }
  return {
    nome,
    cor,
    chapeu,
    expressao: expressaoAutomatica(
      usados.map((u) => u.expressao),
      aleatorio,
    ),
  }
}
