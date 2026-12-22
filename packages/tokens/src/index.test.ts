import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import {
  claro,
  corAgente,
  corBroto,
  coresDeNome,
  coresDoBroto,
  curvas,
  duracoes,
  escuro,
  notch,
  variavel,
} from './index'

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')

test('the CSS has all the dark theme colors', () => {
  for (const [nome, hex] of Object.entries(escuro)) expect(css).toContain(`${variavel(nome)}: ${hex};`)
})

test('the CSS has all the light theme colors', () => {
  for (const [nome, hex] of Object.entries(claro)) expect(css).toContain(`${variavel(nome)}: ${hex};`)
})

test('both themes have the same roles', () => {
  expect(Object.keys(claro).sort()).toEqual(Object.keys(escuro).sort())
})

const luz = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
}

/** WCAG contrast ratio between two #rrggbb colors */
export const contraste = (a: string, b: string) => {
  const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m)
  return ((x ?? 0) + 0.05) / ((y ?? 0) + 0.05)
}

// Graphite palette. The three text tones pass AA (4.5:1) on every background where they appear,
// and so does the text over the primary and the accent. Accent, focus ring and states sit at the 3:1 floor.
const fundos = ['moldura', 'fundo', 'superficie', 'elevada', 'bolha'] as const
const textos = ['texto', 'textoSuave', 'textoFraco'] as const
const estados = ['atencao', 'aoVivo', 'pronto', 'risco', 'erro', 'ia', 'agendado'] as const

const leitura = [
  ...textos.flatMap((t) => fundos.map((f) => [t, f] as const)),
  ['sobrePrincipal', 'principal'],
  ['sobreAcento', 'acento'],
] as const

// the focus ring (:focus-visible) uses aoVivo and goes in with the states
const interface_ = fundos.map((f) => ['acento', f] as const)

const falhas = (
  cores: typeof escuro | typeof claro,
  pares: readonly (readonly [string, string])[],
  minimo: number,
) =>
  pares
    .filter(
      ([fg, bg]) => contraste(cores[fg as keyof typeof cores], cores[bg as keyof typeof cores]) < minimo,
    )
    .map(([fg, bg]) => `${fg}/${bg}`)

for (const [tema, cores] of [
  ['escuro', escuro],
  ['claro', claro],
] as const) {
  test(`reading text passes AA (4.5:1) in theme ${tema}`, () => {
    expect(falhas(cores, leitura, 4.5)).toEqual([])
  })
  test(`accent passes 3:1 in theme ${tema}`, () => {
    expect(falhas(cores, interface_, 3)).toEqual([])
  })
  test(`state colors pass 3:1 on the backgrounds of theme ${tema}`, () => {
    expect(
      falhas(
        cores,
        estados.flatMap((e) => fundos.map((f) => [e, f] as const)),
        3,
      ),
    ).toEqual([])
  })
  test(`field border passes 3:1 on all backgrounds of theme ${tema}`, () => {
    expect(
      falhas(
        cores,
        fundos.map((f) => ['linhaCampo', f] as const),
        3,
      ),
    ).toEqual([])
  })
  test(`in theme ${tema}, the divider line stays lighter than the field border`, () => {
    expect(contraste(cores.linha, cores.fundo)).toBeLessThan(contraste(cores.linhaCampo, cores.fundo))
  })
  test(`weak text stays dimmer than soft text in theme ${tema}`, () => {
    expect(contraste(cores.textoFraco, cores.fundo)).toBeLessThan(contraste(cores.textoSuave, cores.fundo))
  })
  test(`in theme ${tema}, soft and weak stay at least 1.3:1 apart`, () => {
    expect(contraste(cores.textoSuave, cores.textoFraco)).toBeGreaterThanOrEqual(1.3)
  })
}

test('the CSS has the name colors of both themes', () => {
  for (const cores of Object.values(coresDeNome))
    for (const [cor, hex] of Object.entries(cores)) expect(css).toContain(`--nome-${cor}: ${hex};`)
})

test('the CSS has the soft color of each agent (the notch tints the little face with it)', () => {
  for (const [cor, hex] of Object.entries(corAgente)) expect(css).toContain(`--agente-${cor}: ${hex};`)
})

test('the CSS has the notch group (the island is always black, in both themes)', () => {
  for (const [nome, hex] of Object.entries(notch)) expect(css).toContain(`--notch-${nome}: ${hex};`)
})

test('the name colors cover the same colors in both themes', () => {
  expect(Object.keys(coresDeNome.claro).sort()).toEqual(Object.keys(coresDeNome.escuro).sort())
})

// In the light theme, the agent name and the attention text are reading text: 4.5:1 on all backgrounds.
test('in the light theme, agent names and attention text pass 4.5:1 on all backgrounds', () => {
  const ruins = [...Object.entries(coresDeNome.claro), ['atencao', claro.atencao] as const].flatMap(
    ([cor, hex]) => fundos.filter((f) => contraste(hex, claro[f]) < 4.5).map((f) => `${cor}/${f}`),
  )
  expect(ruins).toEqual([])
})

test('corBroto and corAgente have the same keys as coresDoBroto', () => {
  expect(Object.keys(corBroto).sort()).toEqual([...coresDoBroto].sort())
  expect(Object.keys(corAgente).sort()).toEqual([...coresDoBroto].sort())
})

test('the CSS has the motion durations and curves', () => {
  for (const [nome, valor] of Object.entries(duracoes))
    expect(css).toContain(`${variavel(`duracao-${nome}`)}: ${valor};`)
  for (const [nome, valor] of Object.entries(curvas))
    expect(css).toContain(`${variavel(`curva-${nome}`)}: ${valor};`)
})

test('with reduced motion, what enters and leaves is instant', () => {
  const reduzido = css.slice(css.indexOf('prefers-reduced-motion'))
  for (const nome of ['rapido', 'normal', 'lento', 'entra', 'sai'])
    expect(reduzido).toContain(`--duracao-${nome}: 0.01ms;`)
})
