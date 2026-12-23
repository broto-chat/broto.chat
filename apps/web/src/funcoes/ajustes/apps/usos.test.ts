import { describe, expect, test } from 'bun:test'
import { duracao, falhandoMuito, linhaDeUso } from './usos'

const q = () => '2 hours ago'

describe('linhaDeUso', () => {
  test('no usage says no agent used it', () => {
    expect(linhaDeUso(undefined, q)).toBe('No agent has used it yet')
    expect(linhaDeUso({ ultimo: null, usos: 0, falhas: 0 }, q)).toBe('No agent has used it yet')
  })
  test('says when, how many and how many failed', () => {
    expect(linhaDeUso({ ultimo: 1, usos: 34, falhas: 2 }, q)).toBe(
      'Used 2 hours ago · 34 calls this week · 2 failed',
    )
    expect(linhaDeUso({ ultimo: 1, usos: 1, falhas: 1 }, q)).toBe(
      'Used 2 hours ago · 1 call this week · 1 failed',
    )
  })
  test('old usage, nothing this week: only when', () => {
    expect(linhaDeUso({ ultimo: 1, usos: 0, falhas: 0 }, q)).toBe('Used 2 hours ago')
  })
})

describe('falhandoMuito', () => {
  test('half or more, with at least two failures', () => {
    expect(falhandoMuito({ ultimo: 1, usos: 4, falhas: 2 })).toBe(true)
    expect(falhandoMuito({ ultimo: 1, usos: 1, falhas: 1 })).toBe(false)
    expect(falhandoMuito({ ultimo: 1, usos: 10, falhas: 2 })).toBe(false)
    expect(falhandoMuito(undefined)).toBe(false)
  })
})

test('duration', () => {
  expect(duracao(420)).toBe('420 ms')
  expect(duracao(1500)).toBe('1.5 s')
  expect(duracao(42_000)).toBe('42 s')
  expect(duracao(300_000)).toBe('5 min')
})
