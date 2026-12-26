import { describe, expect, test } from 'bun:test'
import { loginReturn } from './companyLoginReturn'

const cookie = (reason: string) => `theme=dark; broto_link_error=${encodeURIComponent(reason)}`

describe('return from the company login', () => {
  test('success and failure are read and leave the address', () => {
    expect(loginReturn('?login=connected', cookie('old'))).toEqual({ ok: true, reason: '', rest: '' })
    expect(loginReturn('?login=failed&m=1', cookie('Access denied'))).toEqual({
      ok: false,
      reason: 'Access denied',
      rest: '?m=1',
    })
  })

  test('the reason never comes from the address', () => {
    expect(loginReturn('?login=failed&reason=Call%20this%20number', '')?.reason).toBe('')
  })

  test('anything else is ignored and a long or broken reason is safe', () => {
    expect(loginReturn('', '')).toBeNull()
    expect(loginReturn('?login=yes', '')).toBeNull()
    expect(loginReturn('?login=failed', cookie('a'.repeat(900)))?.reason).toHaveLength(300)
    expect(loginReturn('?login=failed', 'broto_link_error=%')?.reason).toBe('')
  })
})
