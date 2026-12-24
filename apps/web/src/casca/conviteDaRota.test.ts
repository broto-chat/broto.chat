import { afterEach, describe, expect, test } from 'bun:test'
import { buscaConvite, conviteAberto } from './conviteDaRota'

const fetchOriginal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchOriginal
})

const responde = (f: () => Response) => {
  globalThis.fetch = (async () => f()) as unknown as typeof fetch
}
const invite = { workspace: 'Acme', email: 'ana@example.com', cargo: 'member' }

describe('invite from the link', () => {
  test('server down is not a used invite, and trying again opens it', async () => {
    responde(() => {
      throw new TypeError('Failed to fetch')
    })
    expect(await buscaConvite('abc')).toBe('semConexao')
    responde(() => Response.json(invite))
    expect(await buscaConvite('abc')).toEqual({ token: 'abc', email: 'ana@example.com', workspace: 'Acme' })
  })
  test('a proxy without the server behind it is also a connection error', async () => {
    responde(() => new Response('Bad gateway', { status: 502 }))
    expect(await buscaConvite('abc')).toBe('semConexao')
  })
  test('only the server saying the invite does not exist makes it invalid', async () => {
    responde(() => Response.json({ erro: 'used' }, { status: 404 }))
    expect(await buscaConvite('abc')).toBe('invalido')
  })
  test('only a loaded invite counts as open', () => {
    expect(conviteAberto(null)).toBeUndefined()
    expect(conviteAberto('invalido')).toBeUndefined()
    expect(conviteAberto('semConexao')).toBeUndefined()
    const open = { token: 'abc', email: invite.email, workspace: invite.workspace }
    expect(conviteAberto(open)).toBe(open)
  })
})
