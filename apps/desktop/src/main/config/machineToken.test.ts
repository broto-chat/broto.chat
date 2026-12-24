import { describe, expect, test } from 'bun:test'
import { openToken, type SystemVault, storeToken, tokensOutOfVault } from './machineToken'

const forbidden = () => {
  throw new Error('must not be called')
}
const untouchable: SystemVault = { available: forbidden, encrypt: forbidden, decrypt: forbidden }
const vault: SystemVault = {
  available: () => true,
  encrypt: (t) => `c(${t})`,
  decrypt: (s) => s.slice(2, -1),
}

describe('computer token', () => {
  test('an ad-hoc app stores and reads it without touching the system vault', () => {
    const stored = storeToken('abc', true, untouchable)
    expect(openToken(stored, untouchable)).toBe('abc')
  })
  test('a signed app keeps it in the system vault', () => {
    expect(storeToken('abc', false, vault)).toBe('c(abc)')
    expect(openToken('c(abc)', vault)).toBe('abc')
  })
  test('old tokens leave the vault once', () => {
    const moved = tokensOutOfVault([{ token: 'c(a)' }, { token: 'claro:b' }], vault)
    expect(moved).toEqual([{ token: 'claro:a' }, { token: 'claro:b' }])
    expect(tokensOutOfVault(moved, untouchable)).toEqual(moved)
  })
  test('a refused vault keeps every token as it was and asks only once', () => {
    let asked = 0
    const denied = {
      ...vault,
      decrypt: () => {
        asked++
        throw new Error('denied')
      },
    }
    const before = [{ token: 'c(a)' }, { token: 'c(b)' }]
    expect(tokensOutOfVault(before, denied)).toEqual(before)
    expect(asked).toBe(1)
  })
})
