import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { BROTO_EXPRESSIONS } from '@broto/tipos'
import { aleatorioDe, MIN_OCIOSAS, sorteia, temperamento, trocaReacao } from './temperamento'

const catalogo = readFileSync(new URL('../../../../apps/web/public/broto-pet.js', import.meta.url), 'utf8')

describe('temperament', () => {
  test('is pure and memoized', () => {
    expect(temperamento('a1', 'heureux')).toBe(temperamento('a1', 'heureux'))
  })

  test('distinct ids give distinct profiles', () => {
    const perfis = new Set(
      Array.from({ length: 20 }, (_, i) => JSON.stringify(temperamento(`agente-${i}`, 'neutre'))),
    )
    expect(perfis.size).toBeGreaterThan(15)
  })

  test('every profile has 3+ idle ones and catalog ids', () => {
    for (const exp of BROTO_EXPRESSIONS) {
      for (let i = 0; i < 30; i++) {
        const t = temperamento(`id-${i}`, exp)
        const ids = Object.keys(t.ociosas)
        expect(ids.length).toBeGreaterThanOrEqual(MIN_OCIOSAS)
        for (const id of ids) {
          expect(t.ociosas[id]).toBeGreaterThan(0)
          expect(catalogo.includes(`id:\`${id}\``)).toBe(true)
        }
        for (const [de, para] of Object.entries(t.troca)) {
          expect(catalogo.includes(`id:\`${de}\``)).toBe(true)
          expect(catalogo.includes(`id:\`${para}\``)).toBe(true)
        }
        expect(catalogo.includes(`id:\`${t.jeitoPonteiro}\``)).toBe(true)
      }
    }
  })

  test('interval and aim follow the expression profile, varying ±20%', () => {
    const sono = temperamento('s', 'somnolent')
    expect(sono.intervalo[0]).toBeGreaterThanOrEqual(18 * 0.8 - 0.1)
    expect(sono.intervalo[1]).toBeLessThanOrEqual(36 * 1.2 + 0.1)
    const animado = temperamento('s', 'excite')
    expect(animado.jeitoPonteiro).toBe('brinca-ponteiro')
    expect(animado.troca).toEqual({ comemora: 'saltita' })
    expect(temperamento('s', 'mefiant').trocaChance).toEqual({ concorda: 0.25 })
  })

  test('trocaReacao applies the swap, with chance when there is one', () => {
    const feliz = temperamento('t', 'heureux')
    expect(trocaReacao(feliz, 'concorda')).toBe('pulinho')
    expect(trocaReacao(feliz, 'ops')).toBe('ops')
    const desconfiado = temperamento('t', 'mefiant')
    expect(trocaReacao(desconfiado, 'concorda', () => 0.1)).toBe('desconfia')
    expect(trocaReacao(desconfiado, 'concorda', () => 0.9)).toBe('concorda')
  })

  test('unknown expression falls back to neutral', () => {
    expect(Object.keys(temperamento('x', 'qualquer').ociosas).length).toBeGreaterThanOrEqual(MIN_OCIOSAS)
  })
})

describe('sorteia', () => {
  const t = temperamento('s1', 'neutre')

  test('never repeats the last two', () => {
    const rnd = aleatorioDe(7)
    let ultimas: string[] = []
    for (let i = 0; i < 500; i++) {
      const id = sorteia(t, ultimas, rnd)
      expect(ultimas).not.toContain(id)
      ultimas = [...ultimas, id].slice(-2)
    }
  })

  test('respects the weights', () => {
    const pesado = { ...temperamento('p', 'neutre'), ociosas: { a: 9, b: 1, c: 0.0001 } }
    const rnd = aleatorioDe(3)
    const cont: Record<string, number> = { a: 0, b: 0, c: 0 }
    for (let i = 0; i < 2000; i++) {
      const k = sorteia(pesado, [], rnd) as string
      cont[k] = (cont[k] ?? 0) + 1
    }
    expect(cont.a as number).toBeGreaterThan((cont.b as number) * 5)
  })
})
