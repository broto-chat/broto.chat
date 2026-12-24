import { withTexts } from './lazyTexts'
import { suggestNames } from './management'

export const BROTO_EXPRESSIONS = [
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

const namesOf = <K extends string>(prefix: string, keys: readonly K[]) =>
  withTexts({}, Object.fromEntries(keys.map((c) => [c, `${prefix}.${c}`]))) as Record<K, string>

export const EXPRESSION_NAME: Record<(typeof BROTO_EXPRESSIONS)[number], string> = namesOf(
  'appearance.expression',
  BROTO_EXPRESSIONS,
)

export const BROTO_COLORS = [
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
export type BrotoColor = (typeof BROTO_COLORS)[number]

export const BROTO_HATS = ['nenhum', 'natal', 'bruxa'] as const
export type BrotoHat = (typeof BROTO_HATS)[number]

export const HAT_NAME: Record<BrotoHat, string> = namesOf('appearance.hat', BROTO_HATS)

export const AUTOMATIC_EXPRESSIONS = [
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

export function automaticExpression(used: readonly string[], random: () => number = Math.random): string {
  const account = new Map<string, number>(AUTOMATIC_EXPRESSIONS.map((e) => [e, 0]))
  for (const u of used) if (account.has(u)) account.set(u, (account.get(u) ?? 0) + 1)
  const smaller = Math.min(...account.values())
  const free = AUTOMATIC_EXPRESSIONS.filter((e) => account.get(e) === smaller)
  return free[Math.floor(random() * free.length)] ?? 'neutre'
}

export function automaticAppearance(used: { chapeu: string; cor: string }[]): {
  chapeu: BrotoHat
  cor: BrotoColor
} {
  const hats = BROTO_HATS.filter((c) => c !== 'nenhum')
  const busy = new Set(used.map((u) => `${u.chapeu}|${u.cor}`))
  for (let k = 0; k < hats.length * BROTO_COLORS.length; k++) {
    const hat = hats[k % hats.length] as BrotoHat
    const color = BROTO_COLORS[
      (Math.floor(k / hats.length) + (k % hats.length)) % BROTO_COLORS.length
    ] as BrotoColor
    if (!busy.has(`${hat}|${color}`)) return { chapeu: hat, cor: color }
  }
  return { chapeu: hats[0] as BrotoHat, cor: BROTO_COLORS[0] }
}

export function drawBroto(
  used: { nome: string; cor: string; chapeu: string; expressao: string }[],
  random: () => number = Math.random,
  month: number = new Date().getMonth(),
): { nome: string; cor: BrotoColor; chapeu: BrotoHat; expressao: string } {
  const name =
    suggestNames(
      used.map((u) => u.nome),
      1,
      random,
    )[0] ?? 'Novo'
  const account = new Map<string, number>(BROTO_COLORS.map((c) => [c, 0]))
  for (const u of used) if (account.has(u.cor)) account.set(u.cor, (account.get(u.cor) ?? 0) + 1)
  const smaller = Math.min(...account.values())
  const colors = BROTO_COLORS.filter((c) => account.get(c) === smaller)
  const color = colors[Math.floor(random() * colors.length)] ?? BROTO_COLORS[0]
  const weights: [BrotoHat, number][] = [
    ['nenhum', 4],
    ['natal', month === 11 ? 4 : 1],
    ['bruxa', month === 9 ? 4 : 2],
  ]
  let x = random() * weights.reduce((s, [, p]) => s + p, 0)
  let hat: BrotoHat = 'nenhum'
  for (const [c, p] of weights) {
    x -= p
    if (x < 0) {
      hat = c
      break
    }
  }
  return {
    nome: name,
    cor: color,
    chapeu: hat,
    expressao: automaticExpression(
      used.map((u) => u.expressao),
      random,
    ),
  }
}
