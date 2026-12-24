import { afterEach, describe, expect, test } from 'bun:test'
import { inviteSearch, openInvite } from './routeInvite'

const fetchOriginal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchOriginal
})

const reply = (f: () => Response) => {
  globalThis.fetch = (async () => f()) as unknown as typeof fetch
}
const invite = { workspace: 'Acme', email: 'ana@example.com', cargo: 'member' }

describe('invite from the link', () => {
  test('server down is not a used invite, and trying again opens it', async () => {
    reply(() => {
      throw new TypeError('Failed to fetch')
    })
    expect(await inviteSearch('abc')).toBe('semConexao')
    reply(() => Response.json(invite))
    expect(await inviteSearch('abc')).toEqual({ token: 'abc', email: 'ana@example.com', workspace: 'Acme' })
  })
  test('a proxy without the server behind it is also a connection error', async () => {
    reply(() => new Response('Bad gateway', { status: 502 }))
    expect(await inviteSearch('abc')).toBe('semConexao')
  })
  test('only the server saying the invite does not exist makes it invalid', async () => {
    reply(() => Response.json({ erro: 'used' }, { status: 404 }))
    expect(await inviteSearch('abc')).toBe('invalido')
  })
  test('only a loaded invite counts as open', () => {
    expect(openInvite(null)).toBeUndefined()
    expect(openInvite('invalido')).toBeUndefined()
    expect(openInvite('semConexao')).toBeUndefined()
    const open = { token: 'abc', email: invite.email, workspace: invite.workspace }
    expect(openInvite(open)).toBe(open)
  })
})
