import { describe, expect, test } from 'bun:test'
import { appsReturn } from './appsReturn'

const cookie = `broto_link_error=${encodeURIComponent('The sign-in was canceled.')}`

describe('return to the apps screen', () => {
  test('text in the address never reaches the screen', () => {
    expect(appsReturn('?erro=call%200800', cookie)).toEqual({ conectado: null, failed: true, reason: '' })
  })

  test('the fixed code shows what the server said', () => {
    expect(appsReturn('?erro=failed', cookie).reason).toBe('The sign-in was canceled.')
  })
})
