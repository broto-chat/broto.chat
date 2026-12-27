import { describe, expect, test } from 'bun:test'
import { BROWSER_IDLE_MS, BrowserUse } from './browserUse'

describe('BrowserUse', () => {
  test('an agent browser left unused for 10 minutes is idle', () => {
    const u = new BrowserUse()
    u.touch('paula', 0)
    u.touch('quirino', 5 * 60_000)
    expect(u.idle(BROWSER_IDLE_MS - 1)).toEqual([])
    expect(u.idle(BROWSER_IDLE_MS)).toEqual(['paula'])
    expect(u.idle(15 * 60_000)).toEqual(['paula', 'quirino'])
  })

  test('using it again or closing it resets the count', () => {
    const u = new BrowserUse()
    u.touch('paula', 0)
    u.touch('paula', 9 * 60_000)
    expect(u.idle(BROWSER_IDLE_MS)).toEqual([])
    u.forget('paula')
    expect(u.idle(60 * 60_000)).toEqual([])
  })
})
