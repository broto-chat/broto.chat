import { afterEach, describe, expect, test } from 'bun:test'
import '../common/i18n'
import { ApiError, api, decisionError } from './api'

const fetchOriginal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchOriginal
})

/** swaps fetch for a fake that stores the sent body (no network) */
function fakeFetch(status = 200, response: unknown = { id: 'ap1' }) {
  const bodies: unknown[] = []
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    bodies.push(init?.body ? JSON.parse(String(init.body)) : undefined)
    return new Response(JSON.stringify(response), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return bodies
}

describe('api.decide (#560)', () => {
  test('sends the version of the request the person saw', async () => {
    const bodies = fakeFetch()
    await api.decide('ws1', 'ap1', 'approved', false, { metodo: 'tap' }, 'abcdef0123456789')
    expect(bodies[0]).toEqual({
      decisao: 'approved',
      sempre: false,
      metodo: 'tap',
      versao: 'abcdef0123456789',
    })
  })

  test('without a version, the body stays as before', async () => {
    const bodies = fakeFetch()
    await api.decide('ws1', 'ap1', 'declined')
    expect(bodies[0]).toEqual({ decisao: 'declined', sempre: false })
  })

  test('a request that changed becomes ErroApi 409 with the server text', async () => {
    fakeFetch(409, { erro: 'This request changed. Open it again to decide.' })
    const e = await api.decide('ws1', 'ap1', 'approved', false, undefined, '0000000000000000').catch((x) => x)
    expect(e).toBeInstanceOf(ApiError)
    expect(e.status).toBe(409)
    expect(e.message).toBe('This request changed. Open it again to decide.')
  })
})

describe('api.guardaSegredo (#560)', () => {
  test('sends the request version along with the value', async () => {
    const bodies = fakeFetch()
    await api.guardaSegredo('ws1', 'ap1', 'secret', 'ana', 'abcdef0123456789')
    expect(bodies[0]).toEqual({
      decisao: 'approved',
      valor: 'secret',
      usuario: 'ana',
      versao: 'abcdef0123456789',
    })
  })

  test('without a version, the body stays as before', async () => {
    const bodies = fakeFetch()
    await api.guardaSegredo('ws1', 'ap1', 'secret')
    expect(bodies[0]).toEqual({ decisao: 'approved', valor: 'secret' })
  })
})

describe('error when deciding an approval (#557)', () => {
  test('409: reloads the card and shows the server text', () => {
    let reloaded = 0
    const msg = decisionError(new ApiError(409, 'This request changed.'), () => reloaded++)
    expect(msg).toBe('This request changed.')
    expect(reloaded).toBe(1)
  })

  test('other error: does not reload and uses the default text', () => {
    let reloaded = 0
    expect(decisionError(new ApiError(500, 'x'), () => reloaded++)).toBe(
      "Couldn't record your decision. Try again.",
    )
    expect(decisionError(new Error('network'), () => reloaded++, 'network')).toBe('network')
    expect(reloaded).toBe(0)
  })

  test('the approval screens use the same handling', async () => {
    const { readFileSync } = await import('node:fs')
    for (const f of [
      '../functions/conversation/Chat.tsx',
      '../common/Cards.tsx',
      '../functions/inbox/Inbox.tsx',
    ]) {
      const src = readFileSync(new URL(f, import.meta.url), 'utf8')
      expect(src).toContain('decisionError(')
      expect(src).not.toContain('e.status === 409')
    }
  })
})
