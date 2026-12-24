import { describe, expect, test } from 'bun:test'
import { AUTOMATIC_EXPRESSIONS, BROTO_COLORS, BROTO_HATS, drawBroto } from './appearance'
import { AGENT_NAMES, nameProblem, suggestNames } from './index'

/** Gerador com semente, para o teste ser sempre igual. */
const seed = (s: number) => () => {
  s = (s * 1664525 + 1013904223) % 4294967296
  return s / 4294967296
}

describe('drawn Broto', () => {
  test('free name, least used color, valid hat and face', () => {
    const used = BROTO_COLORS.slice(1).map((color, i) => ({
      nome: AGENT_NAMES[i] as string,
      cor: color,
      chapeu: 'nenhum',
      expressao: 'neutre',
    }))
    const s = drawBroto(used, seed(7))
    expect(used.map((u) => u.nome)).not.toContain(s.nome)
    expect(s.cor).toBe(BROTO_COLORS[0])
    expect(BROTO_HATS).toContain(s.chapeu)
    expect(AUTOMATIC_EXPRESSIONS as readonly string[]).toContain(s.expressao)
  })
  test('different draws give different Brotos, and sometimes no hat', () => {
    const r = seed(42)
    const seen = Array.from({ length: 60 }, () => drawBroto([], r, 5))
    expect(new Set(seen.map((v) => v.nome)).size).toBeGreaterThan(20)
    expect(new Set(seen.map((v) => v.chapeu))).toEqual(new Set(BROTO_HATS))
  })
  test('in December the beanie shows up more', () => {
    const account = (month: number) => {
      const r = seed(3)
      return Array.from({ length: 400 }, () => drawBroto([], r, month)).filter((v) => v.chapeu === 'natal')
        .length
    }
    expect(account(11)).toBeGreaterThan(account(5) * 2)
  })
  test('suggested names: without the used ones; without random, in order', () => {
    expect(suggestNames(['Seiva'], 2)).toEqual(['Tutu', 'Max'])
    expect(suggestNames([], 5, seed(1))).not.toEqual(suggestNames([], 5))
    expect(new Set(AGENT_NAMES).size).toBe(AGENT_NAMES.length)
    for (const n of AGENT_NAMES) expect(nameProblem(n)).toBeNull()
  })
})
