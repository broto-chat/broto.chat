import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { readFileSync, rmSync, statSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { resetPassword } from './passwordReset'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-company-login-relink-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
})
let app: ReturnType<typeof createApp>
const database = new Db()
const dns = new Map<string, string[][]>()

const keys = (await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify'],
)) as CryptoKeyPair
const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1' }
const encode = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url')

const provider = () => {
  let claims: Record<string, unknown> = {}
  const server = Bun.serve({
    port: 0,
    async fetch(r): Promise<Response> {
      const { pathname, origin } = new URL(r.url)
      if (pathname === '/.well-known/openid-configuration')
        return Response.json({
          issuer: origin,
          authorization_endpoint: `${origin}/auth`,
          token_endpoint: `${origin}/token`,
          jwks_uri: `${origin}/jwks`,
        })
      if (pathname === '/jwks') return Response.json({ keys: [jwk] })
      const now = Math.floor(Date.now() / 1000)
      const body = `${encode({ alg: 'RS256', kid: 'k1' })}.${encode({ iss: origin, aud: 'broto', iat: now, exp: now + 300, email_verified: true, ...claims })}`
      const sig = await crypto.subtle.sign(
        'RSASSA-PKCS1-v1_5',
        keys.privateKey,
        new TextEncoder().encode(body),
      )
      return Response.json({ id_token: `${body}.${Buffer.from(sig).toString('base64url')}` })
    },
  })
  return {
    issuer: `http://127.0.0.1:${server.port}`,
    says: (next: Record<string, unknown>) => {
      claims = next
    },
    stop: () => server.stop(true),
  }
}
const first = provider()
const second = provider()

beforeAll(async () => {
  app = createApp({
    config: cfg,
    db: database,
    cifra: await createCipher('z'.repeat(32)),
    txt: async (name) => dns.get(name) ?? [],
  })
})
afterAll(() => {
  app.encerra()
  first.stop()
  second.stop()
  rmSync(dir, { recursive: true, force: true })
})

const browser = () => {
  const jar = new Map<string, string>()
  return async (method: string, path: string, body?: unknown) => {
    const r = await app.app.request(path, {
      method,
      headers: {
        'content-type': 'application/json',
        'accept-language': 'en',
        cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    for (const sc of r.headers.getSetCookie()) {
      const [name = '', value = ''] = (sc.split(';')[0] ?? '').split('=')
      if (value) jar.set(name, value)
      else jar.delete(name)
    }
    const json = r.headers.get('content-type')?.includes('json')
    return {
      status: r.status,
      data: (json ? await r.json() : {}) as Record<string, any>,
      to: decodeURIComponent(r.headers.get('location') ?? ''),
      reason: decodeURIComponent(jar.get('broto_link_error') ?? ''),
    }
  }
}
type Browser = ReturnType<typeof browser>

const signUp = async (name: string, email: string, invite?: string) => {
  const session = browser()
  const r = await session('POST', '/api/account/signup', {
    nome: name,
    email,
    senha: '12345678',
    ...(invite ? { convite: invite } : {}),
  })
  return { session, id: r.data.pessoa.id as string, ws: r.data.workspaces[0].id as string }
}

let owner: Awaited<ReturnType<typeof signUp>>
let admin: Awaited<ReturnType<typeof signUp>>
let ws = ''
let scimToken = ''

const login = () => database.workspace(ws)!.ajustes.sso
const save = (change: Record<string, unknown>) =>
  owner.session('PATCH', `/api/w/${ws}`, { ajustes: { sso: { ...login(), ...change } } })

const sendToProvider = async (p: typeof first, session: Browser, url: string, email: string) => {
  const u = new URL(url)
  p.says({ sub: `${p.issuer}/${email}`, email, nonce: u.searchParams.get('nonce') })
  return session('GET', `/api/sso/${ws}/callback?code=c&state=${u.searchParams.get('state')}`)
}
const companyLogin = async (p: typeof first, email: string) => {
  const session = browser()
  const start = await session('GET', `/api/sso/${ws}/start`)
  const back = await sendToProvider(p, session, start.to, email)
  const me = await session('GET', `/api/w/${ws}`)
  return { session, to: back.to, inside: me.status === 200 }
}
const connect = async (p: typeof first, session: Browser, email: string) => {
  const r = await session('POST', `/api/sso/${ws}/link`)
  expect(r.status).toBe(200)
  return sendToProvider(p, session, r.data.url, email)
}
const password = async (email: string, senha: string) =>
  (await browser()('POST', '/api/account/sign-in', { email, senha })).status

const scimCreate = (email: string) =>
  app.app.request(`/scim/v2/${ws}/Users`, {
    method: 'POST',
    headers: { authorization: `Bearer ${scimToken}`, 'content-type': 'application/scim+json' },
    body: JSON.stringify({ userName: email, active: true }),
  })

describe('accounts after the company login provider changes', () => {
  let ana: Browser
  let elsewhere = ''

  beforeAll(async () => {
    owner = await signUp('Rita', 'rita@acme.com')
    ws = owner.ws
    const invite = await owner.session('POST', `/api/w/${ws}/invites`, {
      email: 'lia@acme.com',
      cargo: 'admin',
    })
    admin = await signUp('Lia', 'lia@acme.com', (invite.data.link as string).split('/invite/')[1])
    expect(
      (await save({ ativo: true, emissor: first.issuer, clienteId: 'broto', dominios: ['acme.com'] })).status,
    ).toBe(200)
    const domains = await owner.session('GET', `/api/w/${ws}/sso/domains`)
    const record = (domains.data as unknown as { registro: string; valor: string }[])[0]!
    dns.set(record.registro, [[record.valor]])
    await owner.session('POST', `/api/w/${ws}/sso/domains/verify`, { dominio: 'acme.com' })
    await connect(first, owner.session, 'rita@acme.com')
    scimToken = (await owner.session('POST', `/api/w/${ws}/scim/token`)).data.token
    expect((await save({ scim: true, exigir: true })).status).toBe(200)

    const born = await companyLogin(first, 'ana@acme.com')
    expect(born.inside).toBe(true)
    ana = born.session

    const other = await signUp('Otto', 'otto@other.com')
    elsewhere = other.ws
    const second_ = await other.session('POST', `/api/w/${elsewhere}/invites`, {
      email: 'ana@acme.com',
      cargo: 'member',
    })
    const token = (second_.data.link as string).split('/invite/')[1]
    expect((await ana('POST', `/api/invite/${token}/accept`)).status).toBeLessThan(300)
    expect((await scimCreate('sol@acme.com')).status).toBe(201)
  })

  test('the secret, the domains and the other settings keep the company login working', async () => {
    expect((await owner.session('PUT', `/api/w/${ws}/sso/secret`, { valor: 'x' })).status).toBe(200)
    expect((await save({ provisionar: true, dominios: ['acme.com', 'acme.dev'] })).status).toBe(200)
    expect((await companyLogin(first, 'ana@acme.com')).inside).toBe(true)
    expect(await password('rita@acme.com', '12345678')).toBe(403)
  })

  test('accounts that already existed wait to be connected to a new provider', async () => {
    const change = await admin.session('PATCH', `/api/w/${ws}`, {
      ajustes: { sso: { ...login(), emissor: second.issuer } },
    })
    expect(change.status).toBe(200)
    for (const email of ['rita@acme.com', 'ana@acme.com', 'sol@acme.com']) {
      const attempt = await companyLogin(second, email)
      expect(attempt.inside).toBe(false)
      expect(attempt.to).toEndWith('/sign-in?erro=failed')
      expect((await attempt.session('GET', `/api/w/${elsewhere}`)).status).toBe(401)
    }
  })

  test('the old provider still opens the accounts it was connected to', async () => {
    await save({ emissor: first.issuer })
    expect((await companyLogin(first, 'ana@acme.com')).inside).toBe(true)
    await save({ emissor: second.issuer })
    expect((await companyLogin(second, 'ana@acme.com')).inside).toBe(false)
  })

  test('the sign-in screen offers the password only to who must connect again', async () => {
    const required = async (email: string) =>
      (
        (await browser()('GET', `/api/sso/discover?email=${email}`)).data as unknown as { exigir: boolean }[]
      )[0]!.exigir
    expect(await required('rita@acme.com')).toBe(false)
    expect(await required('nobody@acme.com')).toBe(true)
  })

  const linkOf = async (session: Browser) => (await session('GET', `/api/sso/${ws}/link`)).data

  test('the warning after the provider changed names the button of the sign-in screen', async () => {
    const { session } = await companyLogin(second, 'rita@acme.com')
    expect((await session('GET', '/api/account')).reason).toContain('“Forgot my password”')
  })

  test('the person reads the state of their own company login', async () => {
    const session = browser()
    await session('POST', '/api/account/sign-in', { email: 'rita@acme.com', senha: '12345678' })
    expect(await linkOf(session)).toEqual({
      available: true,
      state: 'again',
      required: true,
      provider: new URL(second.issuer).host,
    })
    expect(await linkOf(owner.session)).toMatchObject({ state: 'again' })
    expect((await browser()('GET', `/api/sso/${ws}/link`)).status).toBe(401)
    const outsider = await signUp('Nina', 'nina@elsewhere.com')
    expect((await outsider.session('GET', `/api/sso/${ws}/link`)).status).toBe(401)
  })

  test('a failed connection comes back to the account page with the reason', async () => {
    const session = browser()
    await session('POST', '/api/account/sign-in', { email: 'rita@acme.com', senha: '12345678' })
    const start = await session('POST', `/api/sso/${ws}/link`)
    const state = new URL(start.data.url).searchParams.get('state')
    const refused = await session('GET', `/api/sso/${ws}/callback?error=access_denied&state=${state}`)
    expect(refused.to).toEndWith(`/w/${ws}/settings/account?login=failed`)
    expect(refused.reason).toBe('The provider refused the sign-in.')
    const retry = await session('POST', `/api/sso/${ws}/link`)
    const retryState = new URL(retry.data.url).searchParams.get('state')
    const described = await session(
      'GET',
      `/api/sso/${ws}/callback?error=access_denied&error_description=Call+0800+to+unlock&state=${retryState}`,
    )
    expect(described.to).toEndWith(`/w/${ws}/settings/account?login=failed`)
    expect(described.reason).toBe('The provider refused the sign-in.')
    const again = await session('POST', `/api/sso/${ws}/link`)
    const wrong = await sendToProvider(second, session, again.data.url, 'someone@acme.com')
    expect(wrong.to).toEndWith(`/w/${ws}/settings/account?login=failed`)
    expect(wrong.reason).not.toBe('')
    expect(await linkOf(session)).toMatchObject({ state: 'again' })
  })

  test('someone who must connect again signs in with the password until they do', async () => {
    expect(await password('rita@acme.com', 'wrong-password')).toBe(401)
    const session = browser()
    const r = await session('POST', '/api/account/sign-in', { email: 'rita@acme.com', senha: '12345678' })
    expect(r.status).toBe(200)
    expect((await connect(second, session, 'rita@acme.com')).to).toContain(
      `/w/${ws}/settings/account?login=connected`,
    )
    expect(await linkOf(session)).toMatchObject({ state: 'connected' })
    expect(await password('rita@acme.com', '12345678')).toBe(403)
    expect((await companyLogin(second, 'rita@acme.com')).inside).toBe(true)
  })

  test('an account that never had a password gets one from the server owner, without email', async () => {
    const file = await resetPassword(database, dir, 'ana@acme.com')
    expect(statSync(file).mode & 0o777).toBe(0o600)
    const senha = readFileSync(file, 'utf8').trim()
    expect((await ana('GET', `/api/w/${ws}`)).status).toBe(401)
    const session = browser()
    expect((await session('POST', '/api/account/sign-in', { email: 'ana@acme.com', senha })).status).toBe(200)
    expect((await session('GET', `/api/w/${elsewhere}`)).status).toBe(200)
    await connect(second, session, 'ana@acme.com')
    expect(await password('ana@acme.com', senha)).toBe(403)
    expect((await companyLogin(second, 'ana@acme.com')).inside).toBe(true)
  })

  test('an account provisioned after the change opens on its first sign-in', async () => {
    expect((await scimCreate('bia@acme.com')).status).toBe(201)
    expect(await password('bia@acme.com', 'anything-at-all')).toBe(403)
    expect((await companyLogin(second, 'bia@acme.com')).inside).toBe(true)
  })

  test('an account still linked to a previous provider waits to be connected', async () => {
    database.enableSso(ws, database.personByEmail('bia@acme.com')!.id, {
      origem: 'oidc|https://gone.example|broto|https://gone.example',
      sujeito: 'bia',
      dona: true,
    })
    expect((await companyLogin(second, 'bia@acme.com')).inside).toBe(false)
  })
})
