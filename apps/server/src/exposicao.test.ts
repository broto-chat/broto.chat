/**
 * O que a internet enxerga quando o servidor é aberto pelo tailscale funnel (issue #29).
 * Sem rede e sem banco externo. Os `test.todo` são as lacunas achadas na revisão: viram teste de
 * verdade quando a correção entrar (ver as issues ligadas à #29).
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-exposicao-')
const APP_TOKEN = 'a'.repeat(40)
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  APP_TOKEN,
  PUBLIC_URL: 'https://mac.tailnet.ts.net',
})
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  app = createApp({ config: cfg, db: new Db(), cifra: await createCipher('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const request = (method: string, path: string, headers: Record<string, string> = {}, body?: unknown) =>
  app.app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

describe('without a credential, nothing from inside the workspace', () => {
  for (const [method, path] of [
    ['GET', '/api/w/qualquer/agents'],
    ['GET', '/api/w/qualquer/events'],
    ['POST', '/api/w/qualquer/conversations'],
    ['GET', '/api/account/sessions'],
    ['POST', '/api/account/tokens'],
  ] as const)
    test(`${method} ${path} → 401`, async () => {
      expect((await request(method, path)).status).toBe(401)
    })

  test('made-up personal token opens nothing', async () => {
    const r = await request('GET', '/api/w/qualquer/agents', { authorization: 'Bearer brt_naoexiste' })
    expect(r.status).toBe(401)
  })

  test('made-up cookie opens nothing', async () => {
    const r = await request('GET', '/api/w/qualquer/agents', { cookie: 'broto_sessao=inventado' })
    expect(r.status).toBe(401)
  })
})

describe('computer app routes (APP_TOKEN)', () => {
  test('without the header: 404, as if they did not exist', async () => {
    expect((await request('GET', '/api/system/state')).status).toBe(404)
    expect((await request('POST', '/api/system/backup', {}, { destino: '/tmp/x.db' })).status).toBe(404)
  })

  test('with the wrong token (same length or not): 404', async () => {
    for (const t of ['b'.repeat(40), 'curto', '']) {
      const r = await request('GET', '/api/system/state', { 'x-broto-app': t })
      expect(r.status).toBe(404)
    }
  })

  test('with the right token: opens', async () => {
    expect((await request('GET', '/api/system/state', { 'x-broto-app': APP_TOKEN })).status).toBe(200)
  })

  test('the backup refuses a relative destination or one that is not .db', async () => {
    const h = { 'x-broto-app': APP_TOKEN }
    expect((await request('POST', '/api/system/backup', h, { destino: 'x.db' })).status).toBe(400)
    expect((await request('POST', '/api/system/backup', h, { destino: '/etc/passwd' })).status).toBe(400)
  })
})

describe('secrets in the address and in the headers', () => {
  test('trigger with an unknown token: 404', async () => {
    expect((await request('POST', '/api/trigger/inventado', {}, { a: 1 })).status).toBe(404)
  })

  test('person connector with a made-up token does not list tools', async () => {
    const body = { jsonrpc: '2.0', id: 1, method: 'tools/list' }
    const a = await request('POST', '/api/mcp/person/brt_inventado', {}, body)
    const b = await request('POST', '/api/mcp/person', { authorization: 'Bearer brt_inventado' }, body)
    for (const r of [a, b]) expect(await r.text()).not.toContain('"tools"')
  })

  test('the bridge refuses a token that is not from a run', async () => {
    const r = await request(
      'POST',
      '/api/mcp/bridge',
      { authorization: 'Bearer qualquer' },
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    )
    expect(await r.text()).not.toContain('"tools"')
  })

  test('SCIM without a token or with the wrong token: 401', async () => {
    expect((await request('GET', '/scim/v2/inventado/Users')).status).toBe(401)
    const r = await request('GET', '/scim/v2/inventado/Users', { authorization: 'Bearer x' })
    expect(r.status).toBe(401)
  })

  test('/.well-known/* is a JSON 404 (no OAuth)', async () => {
    const r = await request('GET', '/.well-known/oauth-authorization-server')
    expect(r.status).toBe(404)
    expect(r.headers.get('content-type')).toContain('json')
  })

  test('the session cookie goes out Secure, HttpOnly and SameSite when the address is https', async () => {
    const r = await request(
      'POST',
      '/api/account/signup',
      {},
      {
        nome: 'Ana Teste',
        email: 'ana@exemplo.com',
        senha: 'senha-bem-longa-1',
      },
    )
    expect(r.status).toBe(201)
    const sc = r.headers.get('set-cookie') ?? ''
    expect(sc).toContain('HttpOnly')
    expect(sc).toContain('Secure')
    expect(sc).toContain('SameSite=Lax')
  })

  test('wrong login does not say whether the email exists', async () => {
    const a = await request('POST', '/api/account/sign-in', {}, { email: 'ana@exemplo.com', senha: 'errada' })
    const b = await request(
      'POST',
      '/api/account/sign-in',
      {},
      { email: 'ninguem@exemplo.com', senha: 'errada' },
    )
    expect(a.status).toBe(401)
    expect(await a.json()).toEqual(await b.json())
  })
})

describe('attempt limit (#36)', () => {
  test('many wrong passwords in a row → 429 with Retry-After', async () => {
    let r = await request('POST', '/api/account/sign-in', {}, { email: 'alvo@exemplo.com', senha: 'errada' })
    for (let i = 0; i < 12 && r.status === 401; i++)
      r = await request('POST', '/api/account/sign-in', {}, { email: 'alvo@exemplo.com', senha: 'errada' })
    expect(r.status).toBe(429)
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0)
  })

  test('forged X-Forwarded-For does not escape the limit without TRUST_PROXY', async () => {
    const r = await request(
      'POST',
      '/api/account/sign-in',
      { 'x-forwarded-for': '9.9.9.9' },
      { email: 'outro@exemplo.com', senha: 'errada' },
    )
    expect(r.status).toBe(429)
  })

  test('made-up tokens in SCIM, trigger, return link and invite exhaust the per-IP limit', async () => {
    const paths = ['/scim/v2/x/Users', '/api/trigger/x', '/api/hook/x', '/api/invite/x']
    let last = 0
    for (let i = 0; i < 40; i++)
      last = (await request(i % 2 ? 'GET' : 'POST', paths[i % paths.length] as string, {}, undefined)).status
    expect(last).toBe(429)
  })
})

describe('headers, body and Origin (#38)', () => {
  test('responses carry nosniff, frame-ancestors, X-Frame-Options and HSTS (https)', async () => {
    const r = await request('GET', '/api/health')
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(r.headers.get('x-frame-options')).toBe('DENY')
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(r.headers.get('strict-transport-security')).toContain('max-age=')
  })

  test('without https in the address, no HSTS', async () => {
    const d = temporaryFolder('broto-sem-hsts-')
    const a = createApp({
      config: config({
        DATA_DIR: d,
        OLLAMA_URL: 'http://127.0.0.1:1',
        PUBLIC_URL: 'http://broto.exemplo.com',
      }),
      db: new Db(),
      cifra: await createCipher('z'.repeat(32)),
    })
    try {
      const r = await a.app.request('/api/health')
      expect(r.headers.get('x-frame-options')).toBe('DENY')
      expect(r.headers.get('strict-transport-security')).toBeNull()
    } finally {
      a.encerra()
      rmSync(d, { recursive: true, force: true })
    }
  })

  test('body larger than 10 MB is refused with 413', async () => {
    const r = await app.app.request('/api/account/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': String(11 * 1024 * 1024) },
      body: 'x'.repeat(11 * 1024 * 1024),
    })
    expect(r.status).toBe(413)
  })
})

describe('"server without HTTPS" banner (#460)', () => {
  const doOpen = async (publicUrl: string) => {
    const d = temporaryFolder('broto-semhttps-')
    const a = createApp({
      config: config({ DATA_DIR: d, OLLAMA_URL: 'http://127.0.0.1:1', APP_TOKEN, PUBLIC_URL: publicUrl }),
      db: new Db(),
      cifra: await createCipher('z'.repeat(32)),
    })
    const r = await a.app.request('/api/account/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Ana Teste', email: 'ana@exemplo.com', senha: 'senha-bem-longa-1' }),
    })
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const account = async () =>
      (await (await a.app.request('/api/account', { headers: { cookie } })).json()) as { semHttps?: boolean }
    return {
      conta: account,
      fecha: () => {
        a.encerra()
        rmSync(d, { recursive: true, force: true })
      },
    }
  }

  test('http with a non-local address: the owner gets semHttps', async () => {
    const x = await doOpen('http://broto.exemplo.com')
    expect((await x.conta()).semHttps).toBe(true)
    x.fecha()
  }, 30_000)

  test('localhost and https: no banner', async () => {
    for (const u of ['http://localhost:7777', 'http://127.0.0.1:7777', 'https://broto.exemplo.com']) {
      const x = await doOpen(u)
      expect((await x.conta()).semHttps).toBeUndefined()
      x.fecha()
    }
  }, 60_000)

  test('whoever is not the owner does not get it', async () => {
    const d = temporaryFolder('broto-semhttps-membro-')
    const a = createApp({
      config: config({
        DATA_DIR: d,
        OLLAMA_URL: 'http://127.0.0.1:1',
        APP_TOKEN,
        PUBLIC_URL: 'http://broto.exemplo.com',
      }),
      db: new Db(),
      cifra: await createCipher('z'.repeat(32)),
    })
    const post = (url: string, body: unknown, cookie = '') =>
      a.app.request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(body),
      })
    const biscoito = (r: Response) => (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const account = async (cookie: string) =>
      (await (await a.app.request('/api/account', { headers: { cookie } })).json()) as {
        semHttps?: boolean
        workspaces: { id: string; cargo: string }[]
      }
    try {
      const owner = await post('/api/account/signup', {
        nome: 'Ana Teste',
        email: 'ana@exemplo.com',
        senha: 'senha-bem-longa-1',
      })
      const cOwner = biscoito(owner)
      const ws = (await account(cOwner)).workspaces[0]?.id
      const cv = await post(`/api/w/${ws}/invites`, { email: 'beto@exemplo.com', cargo: 'membro' }, cOwner)
      const token = ((await cv.json()) as { link: string }).link.split('/convite/')[1]
      const beto = await post('/api/account/signup', {
        nome: 'Beto Teste',
        email: 'beto@exemplo.com',
        senha: 'senha-bem-longa-2',
        convite: token,
      })
      expect(beto.status).toBe(201)
      const fromBeto = await account(biscoito(beto))
      expect(fromBeto.workspaces.some((w) => w.cargo === 'owner')).toBe(false)
      expect(fromBeto.semHttps).toBeUndefined()
      expect((await account(cOwner)).semHttps).toBe(true)
    } finally {
      a.encerra()
      rmSync(d, { recursive: true, force: true })
    }
  }, 30_000)
})
