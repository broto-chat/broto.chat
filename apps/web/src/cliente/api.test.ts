import { afterEach, describe, expect, test } from 'bun:test'
import '../comum/i18n'
import { api, ErroApi, erroDaDecisao } from './api'

const fetchOriginal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchOriginal
})

/** swaps fetch for a fake that stores the sent body (no network) */
function fetchFalso(status = 200, resposta: unknown = { id: 'ap1' }) {
  const corpos: unknown[] = []
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    corpos.push(init?.body ? JSON.parse(String(init.body)) : undefined)
    return new Response(JSON.stringify(resposta), { status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return corpos
}

describe('api.decide (#560)', () => {
  test('sends the version of the request the person saw', async () => {
    const corpos = fetchFalso()
    await api.decide('ws1', 'ap1', 'approved', false, { metodo: 'tap' }, 'abcdef0123456789')
    expect(corpos[0]).toEqual({
      decisao: 'approved',
      sempre: false,
      metodo: 'tap',
      versao: 'abcdef0123456789',
    })
  })

  test('without a version, the body stays as before', async () => {
    const corpos = fetchFalso()
    await api.decide('ws1', 'ap1', 'declined')
    expect(corpos[0]).toEqual({ decisao: 'declined', sempre: false })
  })

  test('a request that changed becomes ErroApi 409 with the server text', async () => {
    fetchFalso(409, { erro: 'This request changed. Open it again to decide.' })
    const e = await api.decide('ws1', 'ap1', 'approved', false, undefined, '0000000000000000').catch((x) => x)
    expect(e).toBeInstanceOf(ErroApi)
    expect(e.status).toBe(409)
    expect(e.message).toBe('This request changed. Open it again to decide.')
  })
})

describe('api.guardaSegredo (#560)', () => {
  test('sends the request version along with the value', async () => {
    const corpos = fetchFalso()
    await api.guardaSegredo('ws1', 'ap1', 'secret', 'ana', 'abcdef0123456789')
    expect(corpos[0]).toEqual({
      decisao: 'approved',
      valor: 'secret',
      usuario: 'ana',
      versao: 'abcdef0123456789',
    })
  })

  test('without a version, the body stays as before', async () => {
    const corpos = fetchFalso()
    await api.guardaSegredo('ws1', 'ap1', 'secret')
    expect(corpos[0]).toEqual({ decisao: 'approved', valor: 'secret' })
  })
})

describe('error when deciding an approval (#557)', () => {
  test('409: reloads the card and shows the server text', () => {
    let recarregou = 0
    const msg = erroDaDecisao(new ErroApi(409, 'This request changed.'), () => recarregou++)
    expect(msg).toBe('This request changed.')
    expect(recarregou).toBe(1)
  })

  test('other error: does not reload and uses the default text', () => {
    let recarregou = 0
    expect(erroDaDecisao(new ErroApi(500, 'x'), () => recarregou++)).toBe(
      "Couldn't record your decision. Try again.",
    )
    expect(erroDaDecisao(new Error('network'), () => recarregou++, 'network')).toBe('network')
    expect(recarregou).toBe(0)
  })

  test('the approval screens use the same handling', async () => {
    const { readFileSync } = await import('node:fs')
    for (const f of ['../funcoes/conversa/Chat.tsx', '../comum/Cartoes.tsx', '../funcoes/caixa/Caixa.tsx']) {
      const src = readFileSync(new URL(f, import.meta.url), 'utf8')
      expect(src).toContain('erroDaDecisao(')
      expect(src).not.toContain('e.status === 409')
    }
  })
})
