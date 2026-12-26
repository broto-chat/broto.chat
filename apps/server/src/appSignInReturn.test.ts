import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-app-sign-in-')
const database = new Db()
let app: ReturnType<typeof createApp>
let ws = ''
let exchanges = 0
let registeredAs: string | null = null

const provider = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch: async (request) => {
    const { pathname, origin } = new URL(request.url)
    if (pathname.startsWith('/.well-known/oauth-protected-resource'))
      return Response.json({ resource: `${origin}/mcp`, authorization_servers: [origin] })
    if (pathname.startsWith('/.well-known/oauth-authorization-server'))
      return Response.json({
        issuer: origin,
        authorization_endpoint: `${origin}/authorize`,
        token_endpoint: `${origin}/token`,
        registration_endpoint: `${origin}/register`,
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
      })
    if (pathname === '/register') {
      const asked = (await request.json()) as { redirect_uris: string[] }
      return Response.json({
        client_id: 'broto',
        redirect_uris: registeredAs ? [registeredAs] : asked.redirect_uris,
      })
    }
    if (pathname === '/token') {
      exchanges++
      return Response.json({ access_token: 'access-value-1', token_type: 'Bearer' })
    }
    return new Response('sign in', { status: 401 })
  },
})

type Caller = ReturnType<typeof caller>

function caller() {
  let cookie = ''
  return async (method: string, path: string, body?: unknown) => {
    const r = await app.app.request(path, {
      method,
      headers: { 'content-type': 'application/json', 'accept-language': 'en-US', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const set = r.headers.get('set-cookie')
    if (set?.startsWith('broto_sessao=')) cookie = set.split(';')[0] ?? ''
    return r
  }
}

const owner = caller()
const member = caller()
const visitor = caller()

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
  app = createApp({ config: cfg, db: database, cifra: await createCipher('n'.repeat(32)) })
  const password = 'a-long-password-1'
  const r = await owner('POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@return.test',
    senha: password,
  })
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
  database.updateWorkspace(ws, { ajustes: { networkExceptions: [`127.0.0.1:${provider.port}`] } })
  const invite = await owner('POST', `/api/w/${ws}/invites`, { email: 'beto@return.test', cargo: 'admin' })
  const sent = (await invite.json()) as { token?: string; link?: string; url?: string }
  const token = String(sent.link ?? sent.url ?? '').split('/invite/')[1] ?? sent.token
  const joined = await member('POST', '/api/account/signup', {
    nome: 'Beto',
    email: 'beto@return.test',
    senha: password,
    convite: token,
  })
  expect(joined.status).toBe(201)
  expect(database.members(ws)).toHaveLength(2)
})
afterAll(() => {
  app.encerra()
  provider.stop(true)
  rmSync(dir, { recursive: true, force: true })
})

async function start() {
  const made = database.createConnection({
    workspaceId: ws,
    app: 'mcp',
    nome: 'Tool',
    slug: `tool_${crypto.randomUUID().slice(0, 8)}`,
    transporte: 'http',
    url: `http://127.0.0.1:${provider.port}/mcp`,
    args: [],
    autenticacao: 'oauth',
  })
  const r = await owner('POST', `/api/w/${ws}/connections/${made.id}/test`)
  const { entrar } = (await r.json()) as { entrar: string }
  const asked = new URL(entrar).searchParams
  return { id: made.id, state: asked.get('state') ?? '', redirect: asked.get('redirect_uri') ?? '' }
}

const stored = (id: string, state: string) => {
  const c = database.connection(id)
  return {
    estado: c?.estado,
    erro: c?.erro,
    pending: database.connectionByOAuthState(state)?.id,
  }
}

describe('return of an app sign-in', () => {
  test('a new sign-in asks the canonical address', async () => {
    const { redirect } = await start()
    expect(redirect).toEndWith('/api/oauth/callback')
  })

  test('an app registered with the old address keeps asking for it', async () => {
    registeredAs = `${new URL((await start()).redirect).origin}/api/oauth/retorno`
    try {
      const { redirect } = await start()
      expect(redirect).toBe(registeredAs)
    } finally {
      registeredAs = null
    }
  })

  const others: [string, Caller, number][] = [
    ['without a session', visitor, 401],
    ['with the session of another account', member, 403],
  ]
  for (const [name, who, status] of others)
    test(`a visit ${name} leaves the connection as it was`, async () => {
      const { id, state } = await start()
      const before = stored(id, state)
      expect(before.pending).toBe(id)
      const used = exchanges
      for (const query of ['code=x', 'error=access_denied'])
        expect((await who('GET', `/api/oauth/callback?state=${state}&${query}`)).status).toBe(status)
      expect(exchanges).toBe(used)
      expect(stored(id, state)).toEqual(before)
    })

  test('the person who started finishes, also at the address already registered', async () => {
    const { id, state } = await start()
    const used = exchanges
    const r = await owner('GET', `/api/oauth/retorno?state=${state}&code=x`)
    expect(r.headers.get('location')).toBe(`/w/${ws}/settings/apps?conectado=${id}`)
    expect(exchanges).toBe(used + 1)
    expect(database.connectionByOAuthState(state)).toBeFalsy()
  })
})
