import { describe, expect, test } from 'bun:test'
import { usageByAccount } from './usageByAccount'

describe('usage per account', () => {
  test('adds up every line of the same account', () => {
    const u = usageByAccount([
      { conta: { id: 'a' }, execucoes: 2, entrada: 100, saida: 10 },
      { conta: { id: 'a' }, execucoes: 1, entrada: 5, saida: 5 },
      { conta: { id: 'b' }, execucoes: 4, entrada: 1, saida: 1 },
    ])
    expect(u.get('a')).toEqual({ execucoes: 3, tokens: 120 })
    expect(u.get('b')).toEqual({ execucoes: 4, tokens: 2 })
  })
  test('runs without an account belong to none', () => {
    expect(usageByAccount([{ conta: null, execucoes: 9, entrada: 9, saida: 9 }]).size).toBe(0)
  })
})
