import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { signInState } from '@broto/engine'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-connection-notice-')
const database = new Db()
let app: ReturnType<typeof createApp>
let ws = ''
let cookie = ''
let ana = ''
const cipher = await createCipher('n'.repeat(32))
const toolServer = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch: (request) =>
    new URL(request.url).pathname === '/token'
      ? Response.json({ error: 'invalid_grant', error_description: 'call 0800' }, { status: 400 })
      : new Response('not found', { status: 404 }),
})

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
  app = createApp({ config: cfg, db: database, cifra: cipher })
  const r = await app.app.request('/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@notice.test', senha: 'a-long-password-1' }),
  })
  cookie = r.headers.get('set-cookie')?.split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
  ana = database.members(ws)[0]?.id ?? ''
  database.updatePerson(ana, { idioma: 'en' })
})
afterAll(() => {
  app.encerra()
  toolServer.stop(true)
  rmSync(dir, { recursive: true, force: true })
})

const comeBack = async (query: string, language = 'en') => {
  const made = database.createConnection({
    workspaceId: ws,
    app: 'mcp',
    nome: 'Tool',
    slug: `tool_${crypto.randomUUID().slice(0, 8)}`,
    transporte: 'http',
    url: 'https://tool.test/mcp',
    args: [],
    autenticacao: 'oauth',
  })
  const state = signInState(ana)
  database.updatePerson(ana, { idioma: language === 'pt-BR' ? 'pt-BR' : 'en' })
  database.updateConnection(made.id, { oauthEstado: state })
  const r = await app.app.request(`/api/oauth/callback?state=${state}&${query}`, {
    headers: { cookie },
  })
  const reason = /broto_link_error=([^;]*)/.exec(r.headers.get('set-cookie') ?? '')?.[1] ?? ''
  return {
    to: r.headers.get('location'),
    reason: decodeURIComponent(reason),
    stored: database.connection(made.id)?.erro,
  }
}

describe('sign-in failure of an app', () => {
  test('the address carries only a fixed code and the text is ours', async () => {
    const back = await comeBack('error=server_error&error_description=call%200800')
    expect(back.to).toBe(`/w/${ws}/settings/apps?erro=failed`)
    expect(back.reason).toBe('The provider refused the sign-in.')
    expect(back.stored).toBe('The provider refused the sign-in.')
  })

  test('a failed code exchange does not repeat what the app server said', async () => {
    database.updateWorkspace(ws, { ajustes: { networkExceptions: [`127.0.0.1:${toolServer.port}`] } })
    const made = database.createConnection({
      workspaceId: ws,
      app: 'mcp',
      nome: 'Tool',
      slug: 'tool_exchange',
      transporte: 'http',
      url: `http://127.0.0.1:${toolServer.port}/mcp`,
      args: [],
      autenticacao: 'oauth',
    })
    const state = signInState(ana)
    database.updatePerson(ana, { idioma: 'en' })
    database.updateConnection(made.id, { oauthEstado: state })
    for (const [name, value] of [
      [`conexao:${made.id}:cliente`, { client_id: 'broto' }],
      [`conexao:${made.id}:oauth`, { verificador: 'v'.repeat(43) }],
    ] as const)
      database.saveSecret(ws, name, await cipher.cifra(JSON.stringify(value)))
    const r = await app.app.request(`/api/oauth/callback?state=${state}&code=x`, {
      headers: { cookie },
    })
    const reason = /broto_link_error=([^;]*)/.exec(r.headers.get('set-cookie') ?? '')?.[1] ?? ''
    expect(decodeURIComponent(reason)).toBe('The provider refused the sign-in.')
    expect(database.connection(made.id)?.erro).toBe('The provider refused the sign-in.')
  })

  test('a canceled sign-in says so in the person language', async () => {
    const back = await comeBack('error=access_denied', 'pt-BR')
    expect(back.reason).toBe('A entrada foi cancelada.')
  })
})
