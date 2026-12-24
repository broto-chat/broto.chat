import { describe, expect, test } from 'bun:test'
import { failingOften, usageLine, usagesDuration } from './usages'

const q = () => '2 hours ago'

describe('linhaDeUso', () => {
  test('no usage says no agent used it', () => {
    expect(usageLine(undefined, q)).toBe('No agent has used it yet')
    expect(usageLine({ ultimo: null, usos: 0, falhas: 0 }, q)).toBe('No agent has used it yet')
  })
  test('says when, how many and how many failed', () => {
    expect(usageLine({ ultimo: 1, usos: 34, falhas: 2 }, q)).toBe(
      'Used 2 hours ago · 34 calls this week · 2 failed',
    )
    expect(usageLine({ ultimo: 1, usos: 1, falhas: 1 }, q)).toBe(
      'Used 2 hours ago · 1 call this week · 1 failed',
    )
  })
  test('old usage, nothing this week: only when', () => {
    expect(usageLine({ ultimo: 1, usos: 0, falhas: 0 }, q)).toBe('Used 2 hours ago')
  })
})

describe('falhandoMuito', () => {
  test('half or more, with at least two failures', () => {
    expect(failingOften({ ultimo: 1, usos: 4, falhas: 2 })).toBe(true)
    expect(failingOften({ ultimo: 1, usos: 1, falhas: 1 })).toBe(false)
    expect(failingOften({ ultimo: 1, usos: 10, falhas: 2 })).toBe(false)
    expect(failingOften(undefined)).toBe(false)
  })
})

test('duration', () => {
  expect(usagesDuration(420)).toBe('420 ms')
  expect(usagesDuration(1500)).toBe('1.5 s')
  expect(usagesDuration(42_000)).toBe('42 s')
  expect(usagesDuration(300_000)).toBe('5 min')
})
