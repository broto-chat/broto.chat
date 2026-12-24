import { describe, expect, test } from 'bun:test'
import {
  changedPassword,
  errorMessage,
  labelDelete,
  requestCode,
  securityAccountClock,
  tokensNotice,
  waitFromError,
  waitTime,
} from './securityAccount'

describe('password and 2FA in Account (#597)', () => {
  test('429 says how long to wait', () => {
    expect(errorMessage({ status: 429, espera: 45 })).toBe('Too many attempts. Try again in 45 s.')
    expect(errorMessage({ status: 429, espera: 125 })).toBe('Too many attempts. Try again in 3 min.')
    expect(errorMessage({ status: 429 })).toBe('Too many attempts. Wait a bit and try again.')
    expect(waitTime(0.2)).toBe('1 s')
  })
  test('button countdown on 429', () => {
    expect(securityAccountClock(179)).toBe('2:59')
    expect(securityAccountClock(60)).toBe('1:00')
    expect(securityAccountClock(5.2)).toBe('0:06')
    expect(securityAccountClock(-3)).toBe('0:00')
    expect(waitFromError({ status: 429, espera: 180 })).toBe(180)
    expect(waitFromError({ status: 429 })).toBe(0)
    expect(waitFromError({ status: 401, espera: 30 })).toBe(0)
    expect(waitFromError(null)).toBe(0)
  })
  test('other errors use the server message', () => {
    expect(errorMessage({ status: 403, message: 'Wrong password.' })).toBe('Wrong password.')
    expect(errorMessage(null)).toBe('That did not work. Try again.')
  })
  test('only 401 with precisaCodigo clears the code', () => {
    expect(requestCode({ status: 401, dados: { precisaCodigo: true } })).toBe(true)
    expect(requestCode({ status: 403, dados: {} })).toBe(false)
    expect(requestCode({ status: 429 })).toBe(false)
  })
  test('warning and label for the tokens', () => {
    expect(tokensNotice(0)).toBe('')
    expect(tokensNotice(1)).toBe('1 personal token stays valid after the change.')
    expect(tokensNotice(3)).toBe('3 personal tokens stay valid after the change.')
    expect(labelDelete(1)).toBe('Delete the token too')
    expect(labelDelete(3)).toBe('Delete the 3 tokens too')
  })
  test('message after changing', () => {
    expect(changedPassword({ tokensApagados: 0, tokensMantidos: 0 })).toBe('Password changed.')
    expect(changedPassword({ tokensApagados: 0, tokensMantidos: 2 })).toBe(
      'Password changed. 2 personal tokens stay valid.',
    )
    expect(changedPassword({ tokensApagados: 2, tokensMantidos: 0 })).toBe(
      'Password changed. 2 personal tokens deleted.',
    )
    expect(changedPassword({ tokensApagados: 1 })).toBe('Password changed. 1 personal token deleted.')
  })
})
