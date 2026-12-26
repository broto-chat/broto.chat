import { describe, expect, test } from 'bun:test'
import { loginReturn } from './companyLoginReturn'

describe('return from the company login', () => {
  test('success and failure are read and leave the address', () => {
    expect(loginReturn('?login=connected')).toEqual({ ok: true, reason: '', rest: '' })
    expect(loginReturn('?login=failed&reason=Access%20denied&m=1')).toEqual({
      ok: false,
      reason: 'Access denied',
      rest: '?m=1',
    })
  })

  test('anything else is ignored and a long reason is cut', () => {
    expect(loginReturn('')).toBeNull()
    expect(loginReturn('?login=yes')).toBeNull()
    expect(loginReturn(`?login=failed&reason=${'a'.repeat(900)}`)?.reason).toHaveLength(300)
  })
})
