import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { BROTO_EXPRESSIONS } from '@broto/tipos'
import { MIN_IDLE, randomOf, swapReaction, temperament, temperamentDraw } from './temperament'

const catalog = readFileSync(new URL('../../../../apps/web/public/broto-pet.js', import.meta.url), 'utf8')

describe('temperament', () => {
  test('is pure and memoized', () => {
    expect(temperament('a1', 'heureux')).toBe(temperament('a1', 'heureux'))
  })

  test('distinct ids give distinct profiles', () => {
    const profiles = new Set(
      Array.from({ length: 20 }, (_, i) => JSON.stringify(temperament(`agente-${i}`, 'neutre'))),
    )
    expect(profiles.size).toBeGreaterThan(15)
  })

  test('every profile has 3+ idle ones and catalog ids', () => {
    for (const exp of BROTO_EXPRESSIONS) {
      for (let i = 0; i < 30; i++) {
        const t = temperament(`id-${i}`, exp)
        const ids = Object.keys(t.ociosas)
        expect(ids.length).toBeGreaterThanOrEqual(MIN_IDLE)
        for (const id of ids) {
          expect(t.ociosas[id]).toBeGreaterThan(0)
          expect(catalog.includes(`id:\`${id}\``)).toBe(true)
        }
        for (const [ofOf, target] of Object.entries(t.troca)) {
          expect(catalog.includes(`id:\`${ofOf}\``)).toBe(true)
          expect(catalog.includes(`id:\`${target}\``)).toBe(true)
        }
        expect(catalog.includes(`id:\`${t.jeitoPonteiro}\``)).toBe(true)
      }
    }
  })

  test('interval and aim follow the expression profile, varying ±20%', () => {
    const sleep = temperament('s', 'somnolent')
    expect(sleep.intervalo[0]).toBeGreaterThanOrEqual(18 * 0.8 - 0.1)
    expect(sleep.intervalo[1]).toBeLessThanOrEqual(36 * 1.2 + 0.1)
    const animated = temperament('s', 'excite')
    expect(animated.jeitoPonteiro).toBe('brinca-ponteiro')
    expect(animated.troca).toEqual({ comemora: 'saltita' })
    expect(temperament('s', 'mefiant').trocaChance).toEqual({ concorda: 0.25 })
  })

  test('swapReaction applies the swap, with chance when there is one', () => {
    const happy = temperament('t', 'heureux')
    expect(swapReaction(happy, 'concorda')).toBe('pulinho')
    expect(swapReaction(happy, 'ops')).toBe('ops')
    const wary = temperament('t', 'mefiant')
    expect(swapReaction(wary, 'concorda', () => 0.1)).toBe('desconfia')
    expect(swapReaction(wary, 'concorda', () => 0.9)).toBe('concorda')
  })

  test('unknown expression falls back to neutral', () => {
    expect(Object.keys(temperament('x', 'qualquer').ociosas).length).toBeGreaterThanOrEqual(MIN_IDLE)
  })
})

describe('sorteia', () => {
  const t = temperament('s1', 'neutre')

  test('never repeats the last two', () => {
    const rnd = randomOf(7)
    let last: string[] = []
    for (let i = 0; i < 500; i++) {
      const id = temperamentDraw(t, last, rnd)
      expect(last).not.toContain(id)
      last = [...last, id].slice(-2)
    }
  })

  test('respects the weights', () => {
    const heavy = { ...temperament('p', 'neutre'), ociosas: { a: 9, b: 1, c: 0.0001 } }
    const rnd = randomOf(3)
    const count: Record<string, number> = { a: 0, b: 0, c: 0 }
    for (let i = 0; i < 2000; i++) {
      const k = temperamentDraw(heavy, [], rnd) as string
      count[k] = (count[k] ?? 0) + 1
    }
    expect(count.a as number).toBeGreaterThan((count.b as number) * 5)
  })
})
