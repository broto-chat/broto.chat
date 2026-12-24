import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import {
  agentColor,
  brotoColor,
  brotoColors,
  curves,
  dark,
  durations,
  lightMode,
  nameColors,
  notch,
  variable,
} from './index'

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')

test('the CSS has all the dark theme colors', () => {
  for (const [name, hex] of Object.entries(dark)) expect(css).toContain(`${variable(name)}: ${hex};`)
})

test('the CSS has all the light theme colors', () => {
  for (const [name, hex] of Object.entries(lightMode)) expect(css).toContain(`${variable(name)}: ${hex};`)
})

test('both themes have the same roles', () => {
  expect(Object.keys(lightMode).sort()).toEqual(Object.keys(dark).sort())
})

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
}

/** WCAG contrast ratio between two #rrggbb colors */
export const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m)
  return ((x ?? 0) + 0.05) / ((y ?? 0) + 0.05)
}

// Graphite palette. The three text tones pass AA (4.5:1) on every background where they appear,
// and so does the text over the primary and the accent. Accent, focus ring and states sit at the 3:1 floor.
const backgrounds = ['moldura', 'fundo', 'superficie', 'elevada', 'bolha'] as const
const texts = ['texto', 'textoSuave', 'textoFraco'] as const
const states = ['atencao', 'aoVivo', 'pronto', 'risco', 'erro', 'ia', 'agendado'] as const

const reading = [
  ...texts.flatMap((t) => backgrounds.map((f) => [t, f] as const)),
  ['sobrePrincipal', 'principal'],
  ['sobreAcento', 'acento'],
] as const

// the focus ring (:focus-visible) uses aoVivo and goes in with the states
const interface_ = backgrounds.map((f) => ['acento', f] as const)

const failures = (
  colors: typeof dark | typeof lightMode,
  pairs: readonly (readonly [string, string])[],
  minimum: number,
) =>
  pairs
    .filter(
      ([fg, bg]) => contrast(colors[fg as keyof typeof colors], colors[bg as keyof typeof colors]) < minimum,
    )
    .map(([fg, bg]) => `${fg}/${bg}`)

for (const [theme, colors] of [
  ['escuro', dark],
  ['claro', lightMode],
] as const) {
  test(`reading text passes AA (4.5:1) in theme ${theme}`, () => {
    expect(failures(colors, reading, 4.5)).toEqual([])
  })
  test(`accent passes 3:1 in theme ${theme}`, () => {
    expect(failures(colors, interface_, 3)).toEqual([])
  })
  test(`state colors pass 3:1 on the backgrounds of theme ${theme}`, () => {
    expect(
      failures(
        colors,
        states.flatMap((e) => backgrounds.map((f) => [e, f] as const)),
        3,
      ),
    ).toEqual([])
  })
  test(`field border passes 3:1 on all backgrounds of theme ${theme}`, () => {
    expect(
      failures(
        colors,
        backgrounds.map((f) => ['linhaCampo', f] as const),
        3,
      ),
    ).toEqual([])
  })
  test(`in theme ${theme}, the divider line stays lighter than the field border`, () => {
    expect(contrast(colors.linha, colors.fundo)).toBeLessThan(contrast(colors.linhaCampo, colors.fundo))
  })
  test(`weak text stays dimmer than soft text in theme ${theme}`, () => {
    expect(contrast(colors.textoFraco, colors.fundo)).toBeLessThan(contrast(colors.textoSuave, colors.fundo))
  })
  test(`in theme ${theme}, soft and weak stay at least 1.3:1 apart`, () => {
    expect(contrast(colors.textoSuave, colors.textoFraco)).toBeGreaterThanOrEqual(1.3)
  })
}

test('the CSS has the name colors of both themes', () => {
  for (const colors of Object.values(nameColors))
    for (const [color, hex] of Object.entries(colors)) expect(css).toContain(`--nome-${color}: ${hex};`)
})

test('the CSS has the soft color of each agent (the notch tints the little face with it)', () => {
  for (const [color, hex] of Object.entries(agentColor)) expect(css).toContain(`--agente-${color}: ${hex};`)
})

test('the CSS has the notch group (the island is always black, in both themes)', () => {
  for (const [name, hex] of Object.entries(notch)) expect(css).toContain(`--notch-${name}: ${hex};`)
})

test('the name colors cover the same colors in both themes', () => {
  expect(Object.keys(nameColors.claro).sort()).toEqual(Object.keys(nameColors.escuro).sort())
})

// In the light theme, the agent name and the attention text are reading text: 4.5:1 on all backgrounds.
test('in the light theme, agent names and attention text pass 4.5:1 on all backgrounds', () => {
  const bad = [...Object.entries(nameColors.claro), ['atencao', lightMode.atencao] as const].flatMap(
    ([color, hex]) =>
      backgrounds.filter((f) => contrast(hex, lightMode[f]) < 4.5).map((f) => `${color}/${f}`),
  )
  expect(bad).toEqual([])
})

test('in the light theme, the attention badge passes 4.5:1 over its own tint', () => {
  const tinted = (bg: string) =>
    `#${[1, 3, 5]
      .map((i) => {
        const fg = Number.parseInt(lightMode.atencao.slice(i, i + 2), 16)
        const under = Number.parseInt(bg.slice(i, i + 2), 16)
        return Math.round(fg * 0.13 + under * 0.87)
          .toString(16)
          .padStart(2, '0')
      })
      .join('')}`
  expect(backgrounds.filter((f) => contrast(lightMode.atencao, tinted(lightMode[f])) < 4.5)).toEqual([])
})

test('brotoColor and agentColor have the same keys as brotoColors', () => {
  expect(Object.keys(brotoColor).sort()).toEqual([...brotoColors].sort())
  expect(Object.keys(agentColor).sort()).toEqual([...brotoColors].sort())
})

test('the CSS has the motion durations and curves', () => {
  for (const [name, value] of Object.entries(durations))
    expect(css).toContain(`${variable(`duracao-${name}`)}: ${value};`)
  for (const [name, value] of Object.entries(curves))
    expect(css).toContain(`${variable(`curva-${name}`)}: ${value};`)
})

test('with reduced motion, what enters and leaves is instant', () => {
  const reduced = css.slice(css.indexOf('prefers-reduced-motion'))
  for (const name of ['rapido', 'normal', 'lento', 'entra', 'sai'])
    expect(reduced).toContain(`--duracao-${name}: 0.01ms;`)
})
