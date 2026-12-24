import { describe, expect, test } from 'bun:test'

const browser = globalThis as unknown as { window?: unknown }
const before = browser.window
browser.window = { addEventListener() {} }
const { Decision } = await import('./Preview')
if (before === undefined) delete browser.window
else browser.window = before

const request = (id: string, versao = 1) => ({ id, versao, ferramenta: 'cofre_pedir' })

describe('decision in the inbox preview', () => {
  test('each request gets its own form', () => {
    expect(Decision({ request: request('one') }).key).toBe('one')
    expect(Decision({ request: request('two') }).key).toBe('two')
  })

  test('an update to the same request keeps the form', () => {
    expect(Decision({ request: request('one', 2) }).key).toBe(Decision({ request: request('one') }).key)
  })
})
