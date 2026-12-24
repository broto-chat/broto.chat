import { describe, expect, test } from 'bun:test'
import { hashToken, newPasswordError, waitText } from './forgottenPassword'

describe('forgotten password (#717)', () => {
  test('the token comes from the hash and a hash without a token gives null', () => {
    expect(hashToken('#t=abc123')).toBe('abc123')
    expect(hashToken('#x=1&t=a%2Bb')).toBe('a+b')
    expect(hashToken('')).toBeNull()
    expect(hashToken('#t=')).toBeNull()
  })
  test('the 429 wait speaks in seconds or minutes', () => {
    expect(waitText(1)).toContain('1 second ')
    expect(waitText(40)).toContain('40 seconds')
    expect(waitText(61)).toContain('2 minutes')
    expect(waitText(60)).toContain('1 minute ')
  })
  test('new password: minimum 8 and both equal', () => {
    expect(newPasswordError('short', 'short')).toContain('8 characters')
    expect(newPasswordError('goodpass123', 'other12345')).toContain("don't match")
    expect(newPasswordError('goodpass123', 'goodpass123')).toBe('')
  })
})
