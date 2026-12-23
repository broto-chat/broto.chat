import { describe, expect, test } from 'bun:test'
import { erroDaSenhaNova, textoDaEspera, tokenDoHash } from './senhaEsquecida'

describe('forgotten password (#717)', () => {
  test('the token comes from the hash and a hash without a token gives null', () => {
    expect(tokenDoHash('#t=abc123')).toBe('abc123')
    expect(tokenDoHash('#x=1&t=a%2Bb')).toBe('a+b')
    expect(tokenDoHash('')).toBeNull()
    expect(tokenDoHash('#t=')).toBeNull()
  })
  test('the 429 wait speaks in seconds or minutes', () => {
    expect(textoDaEspera(1)).toContain('1 second ')
    expect(textoDaEspera(40)).toContain('40 seconds')
    expect(textoDaEspera(61)).toContain('2 minutes')
    expect(textoDaEspera(60)).toContain('1 minute ')
  })
  test('new password: minimum 8 and both equal', () => {
    expect(erroDaSenhaNova('short', 'short')).toContain('8 characters')
    expect(erroDaSenhaNova('goodpass123', 'other12345')).toContain("don't match")
    expect(erroDaSenhaNova('goodpass123', 'goodpass123')).toBe('')
  })
})
