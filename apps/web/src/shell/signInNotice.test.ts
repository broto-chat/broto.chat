import { describe, expect, test } from 'bun:test'
import { signInNotice } from './signInNotice'

const cookie = (reason: string) => `theme=dark; broto_link_error=${encodeURIComponent(reason)}`

describe('notice on the sign-in screen', () => {
  test('the reason comes from the server cookie', () => {
    expect(signInNotice('?erro=failed&m=1', cookie('Sign-in expired'))).toEqual({
      reason: 'Sign-in expired',
      rest: '?m=1',
    })
  })

  test('only the server mark brings a reason', () => {
    expect(signInNotice('?erro=other', '')?.reason).toBe('')
    expect(signInNotice('?erro=other', cookie('old'))?.reason).toBe('')
    expect(signInNotice('?erro=failed', '')?.reason).toBe('')
  })

  test('without the mark there is no notice', () => {
    expect(signInNotice('', cookie('old'))).toBeNull()
  })
})
