import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-sso-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>
const database = new Db()
/** DNS de mentira para a prova de domínio: nome → registros TXT */
const dns = new Map<string, string[][]>()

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
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

/** Um navegador de teste: guarda os cookies pelo nome, como um de verdade. */
const browser = () => {
  const potes = new Map<string, string>()
  const get = (r: Response) => {
    for (const sc of r.headers.getSetCookie()) {
      const [pair = ''] = sc.split(';')
      const [name = '', value = ''] = pair.split('=')
      if (value && !/max-age=0/i.test(sc)) potes.set(name, value)
      else potes.delete(name)
    }
  }
  const cookie = () => [...potes].map(([k, v]) => `${k}=${v}`).join('; ')
  const goes = async (
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; dados: Json; onde: string; cookies: string }> => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie: cookie() },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    get(r)
    const type = r.headers.get('content-type') ?? ''
    return {
      status: r.status,
      dados: type.includes('json') ? await r.json() : await r.text(),
      onde: decodeURIComponent(r.headers.get('location') ?? ''),
      cookies: r.headers.getSetCookie().join('\n'),
    }
  }
  return Object.assign(goes, { cookie })
}

const eu = browser()
let ws = ''

// ---- um provedor OIDC de mentira, com chave RSA de verdade
const pair = (await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify'],
)) as CryptoKeyPair
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', use: 'sig', alg: 'RS256' }
const b64 = (x: unknown) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url')
const sign = async (claims: Record<string, unknown>) => {
  const body = `${b64({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${b64(claims)}`
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(body))
  return `${body}.${Buffer.from(sig).toString('base64url')}`
}
let next: Record<string, unknown> = {}
let challenge = ''
let port = 0
const idp: ReturnType<typeof Bun.serve> = Bun.serve({
  port: 0,
  async fetch(r): Promise<Response> {
    const u = new URL(r.url)
    const base = `http://127.0.0.1:${port}`
    if (u.pathname === '/.well-known/openid-configuration')
      return Response.json({
        issuer: base,
        authorization_endpoint: `${base}/auth`,
        token_endpoint: `${base}/token`,
        jwks_uri: `${base}/jwks`,
      })
    if (u.pathname === '/jwks') return Response.json({ keys: [jwk] })
    if (u.pathname === '/token') {
      const f = new URLSearchParams(await r.text())
      const account = Buffer.from(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(f.get('code_verifier') ?? '')),
      ).toString('base64url')
      if (account !== challenge || f.get('client_secret') !== 'segredo-do-cliente')
        return Response.json({ error: 'invalid_grant' }, { status: 400 })
      const now = Math.floor(Date.now() / 1000)
      return Response.json({
        id_token: await sign({ iss: base, aud: 'broto', iat: now, exp: now + 300, ...next }),
      })
    }
    return new Response('?', { status: 404 })
  },
})
port = idp.port ?? 0
afterAll(() => idp.stop(true))

/** Começa o login como um navegador: guarda o cookie que prende o state (#688). */
const start = async (cookie = '', extra = '') => {
  const ini = await app.app.request(`/api/sso/${ws}/start${extra}`, { headers: { cookie } })
  const ida = new URL(ini.headers.get('location') ?? '')
  challenge = ida.searchParams.get('code_challenge') ?? ''
  const stuck = (ini.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  return {
    ida,
    preso: stuck,
    state: ida.searchParams.get('state') ?? '',
    nonce: ida.searchParams.get('nonce'),
  }
}
const rollback = (state: string, cookie: string) =>
  app.app.request(`/api/sso/${ws}/callback?code=abc&state=${state}`, { headers: { cookie } })
/** Prova o domínio no DNS de mentira. */
const proof = async (who: ReturnType<typeof browser>, w: string, domain: string) => {
  const list = (await who('GET', `/api/w/${w}/sso/domains`)).dados as Json[]
  const x = list.find((y) => y.dominio === domain)
  dns.set(x.registro, [[x.valor]])
  return who('POST', `/api/w/${w}/sso/domains/verify`, { dominio: domain })
}

describe('SSO (OIDC)', () => {
  let department = ''
  test('signs in through the provider, becomes a member, groups become departments and password stops working', async () => {
    const r = await eu('POST', '/api/account/signup', {
      nome: 'Rita',
      email: 'rita@acme.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    department = (await eu('POST', `/api/w/${ws}/departments`, { nome: 'Vendas' })).dados.id
    const issuer = `http://127.0.0.1:${idp.port}`
    expect((await eu('POST', `/api/w/${ws}/sso/test`, { emissor: issuer })).dados.ok).toBe(true)
    expect(
      (await eu('PUT', `/api/w/${ws}/sso/secret`, { valor: 'segredo-do-cliente' })).dados.segredoGuardado,
    ).toBe(true)
    const aj = await eu('PATCH', `/api/w/${ws}`, {
      ajustes: {
        sso: {
          ativo: true,
          emissor: issuer,
          clienteId: 'broto',
          dominios: ['acme.com'],
          exigir: true,
          provisionar: true,
          cargoPadrao: 'membro',
          grupos: [{ grupo: 'vendas', cargoTimeId: null, setorId: department }],
        },
        visibilidade: 'setores',
      },
    })
    expect(aj.status).toBe(200)
    // sem prova de domínio, o domínio não exige SSO nem aparece na descoberta
    expect((await eu('GET', '/api/sso/discover?email=ze@acme.com')).dados).toEqual([])
    const withoutRecord = await eu('POST', `/api/w/${ws}/sso/domains/verify`, { dominio: 'acme.com' })
    expect(withoutRecord.status).toBe(400)
    expect((await proof(eu, ws, 'acme.com')).dados.provado).toBe(true)
    const desc = await eu('GET', '/api/sso/discover?email=ze@acme.com')
    expect(desc.dados[0].id).toBe(ws)

    const ze = browser()
    const { ida, preso } = await start()
    expect(ida.pathname).toBe('/auth')
    expect(preso).toStartWith('broto_sso_')
    next = {
      sub: 'u-ze',
      email: 'ze@acme.com',
      email_verified: true,
      name: 'Zé Souza',
      nonce: ida.searchParams.get('nonce'),
      groups: ['vendas'],
    }
    const v = await rollback(ida.searchParams.get('state') ?? '', preso)
    expect(v.headers.get('location')).toContain(`/w/${ws}`)
    const cookie = (v.headers.get('set-cookie') ?? '').match(/broto_sessao=[^;]+/)?.[0] ?? ''
    expect(cookie).not.toBe('')
    const panel = await app.app.request(`/api/w/${ws}`, { headers: { cookie } })
    expect(panel.status).toBe(200)
    const pd = (await panel.json()) as Json
    expect(pd.cargo).toBe('member')
    expect(pd.escopo).toBe('setores')
    expect(pd.setores.map((s: Json) => s.id)).toEqual([department])
    expect(pd.workspace.ajustes.sso.clienteId).toBe('')
    // o mesmo state não serve duas vezes
    const again = await rollback(ida.searchParams.get('state') ?? '', preso)
    expect(again.headers.get('location')).toContain('/entrar?erro=')
    const password = await ze('POST', '/api/account/sign-in', { email: 'ze@acme.com', senha: 'qualquer' })
    expect(password.status).toBe(403)
  })

  test('email_verified missing, false or odd does not get in', async () => {
    for (const ev of [undefined, false, 'false', 'sim', 1]) {
      const { ida, preso } = await start()
      next = {
        sub: 'u-nv',
        email: 'nv@acme.com',
        email_verified: ev,
        nonce: ida.searchParams.get('nonce'),
      }
      const v = await rollback(ida.searchParams.get('state') ?? '', preso)
      expect(v.headers.get('location')).toContain('/entrar?erro=')
      expect(decodeURIComponent(v.headers.get('location') ?? '')).toContain('email not verified')
    }
  })

  test('email_verified "true" (text) is accepted, as Cognito sends it', async () => {
    const { ida, preso } = await start()
    next = {
      sub: 'u-txt',
      email: 'txt@acme.com',
      email_verified: 'true',
      nonce: ida.searchParams.get('nonce'),
    }
    const v = await rollback(ida.searchParams.get('state') ?? '', preso)
    expect(v.headers.get('location')).toContain(`/w/${ws}`)
  })

  test('swapped nonce or outside domain do not get in', async () => {
    const { ida, preso } = await start()
    next = { sub: 'u-x', email: 'x@acme.com', nonce: 'outro' }
    const v = await rollback(ida.searchParams.get('state') ?? '', preso)
    expect(decodeURIComponent(v.headers.get('location') ?? '')).toContain('nonce')

    const { ida: ida2, preso: stuck2 } = await start()
    next = { sub: 'u-y', email: 'y@fora.com', email_verified: true, nonce: ida2.searchParams.get('nonce') }
    const v2 = await rollback(ida2.searchParams.get('state') ?? '', stuck2)
    expect(decodeURIComponent(v2.headers.get('location') ?? '')).toContain('is not from a domain')
  })
})

describe('team membership after leaving', () => {
  const GONE = 'no longer on this team'
  const signIn = async (sub: string, email: string) => {
    const a = await start()
    next = { sub, email, email_verified: true, name: 'Duda Reis', nonce: a.nonce }
    const v = await rollback(a.state, a.preso)
    return {
      onde: decodeURIComponent(v.headers.get('location') ?? ''),
      sessao: (v.headers.get('set-cookie') ?? '').includes('broto_sessao='),
    }
  }
  const member = (email: string) => database.members(ws).find((m) => m.email === email)
  const remove = async (email: string) => {
    expect((await eu('DELETE', `/api/w/${ws}/members/${member(email)?.id}`)).status).toBe(200)
  }

  test('a first sign-in creates the member, and a removed one does not come back', async () => {
    expect((await signIn('u-duda', 'duda@acme.com')).sessao).toBe(true)
    await remove('duda@acme.com')
    const back = await signIn('u-duda', 'duda@acme.com')
    expect(back.onde).toContain(GONE)
    expect(back.sessao).toBe(false)
    expect(member('duda@acme.com')).toBeUndefined()
    // a new address at the provider is still the same person
    expect((await signIn('u-duda', 'duda.reis@acme.com')).onde).toContain(GONE)
  })

  test('a new invitation gives the access back, one time only', async () => {
    expect(
      (await eu('POST', `/api/w/${ws}/invites`, { email: 'duda@acme.com', cargo: 'admin' })).status,
    ).toBe(201)
    expect((await signIn('u-duda', 'duda@acme.com')).sessao).toBe(true)
    expect(member('duda@acme.com')?.cargo).toBe('admin')
    expect(database.invites(ws)).toEqual([])
    await remove('duda@acme.com')
    expect((await signIn('u-duda', 'duda@acme.com')).onde).toContain(GONE)
  })

  test('an invitation from before the removal does not count', async () => {
    await eu('POST', `/api/w/${ws}/invites`, { email: 'nina@acme.com' })
    expect((await signIn('u-nina', 'nina@acme.com')).sessao).toBe(true)
    await remove('nina@acme.com')
    expect((await signIn('u-nina', 'nina@acme.com')).onde).toContain(GONE)
  })

  test('deleting the account afterwards does not open a way back', async () => {
    database.deletePerson(database.personByEmail('nina@acme.com')?.id ?? '')
    expect((await signIn('u-nina', 'nina@acme.com')).onde).toContain(GONE)
    expect(database.personByEmail('nina@acme.com')).toBeNull()
    await eu('POST', `/api/w/${ws}/invites`, { email: 'nina@acme.com' })
    expect((await signIn('u-nina', 'nina@acme.com')).sessao).toBe(true)
  })

  test('reactivation through SCIM gives the access back', async () => {
    const token = (await eu('POST', `/api/w/${ws}/scim/token`)).dados.token
    const sso = (await eu('GET', `/api/w/${ws}`)).dados.workspace.ajustes.sso
    await eu('PATCH', `/api/w/${ws}`, { ajustes: { sso: { ...sso, scim: true } } })
    const id = database.personByEmail('duda@acme.com')?.id
    const r = await app.app.request(`/scim/v2/${ws}/Users/${id}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/scim+json' },
      body: JSON.stringify({
        schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
        Operations: [{ op: 'replace', path: 'active', value: true }],
      }),
    })
    expect(r.status).toBe(200)
    expect((await signIn('u-duda', 'duda@acme.com')).sessao).toBe(true)
  })
})

describe('SSO only gets into an account linked to it (#688)', () => {
  /** Mal cria o próprio workspace e liga SSO com o provedor dele. */
  const bad = browser()
  let wsBad = ''
  const enableBadSso = async (domain: string) => {
    const sso = (await bad('GET', `/api/w/${wsBad}`)).dados.workspace.ajustes.sso
    await bad('PUT', `/api/w/${wsBad}/sso/secret`, { valor: 'segredo-do-cliente' })
    return bad('PATCH', `/api/w/${wsBad}`, {
      ajustes: {
        sso: {
          ...sso,
          ativo: true,
          emissor: `http://127.0.0.1:${idp.port}`,
          clienteId: 'broto',
          dominios: [domain],
          provisionar: true,
        },
      },
    })
  }
  const badLogin = async (email: string, sub = 'u-mal') => {
    const ini = await app.app.request(`/api/sso/${wsBad}/start`)
    const ida = new URL(ini.headers.get('location') ?? '')
    challenge = ida.searchParams.get('code_challenge') ?? ''
    const stuck = (ini.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    next = { sub, email, email_verified: true, nonce: ida.searchParams.get('nonce') }
    return app.app.request(`/api/sso/${wsBad}/callback?code=abc&state=${ida.searchParams.get('state')}`, {
      headers: { cookie: stuck },
    })
  }

  test('owner of another workspace with their own provider does not get into the account of someone who already exists', async () => {
    wsBad = (
      await bad('POST', '/api/account/signup', { nome: 'Mal', email: 'mal@fora.dev', senha: '12345678' })
    ).dados.workspaces[0].id
    expect((await enableBadSso('acme.com')).status).toBe(200)
    // acme.com já foi provado pelo workspace da Rita: o Mal não prova
    const list = (await bad('GET', `/api/w/${wsBad}/sso/domains`)).dados as Json[]
    dns.set(list[0].registro, [[list[0].valor]])
    expect((await bad('POST', `/api/w/${wsBad}/sso/domains/verify`, { dominio: 'acme.com' })).status).toBe(
      409,
    )
    const v = await badLogin('rita@acme.com')
    expect(decodeURIComponent(v.headers.get('location') ?? '')).toContain('has not been proven')
    expect(v.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
  })

  test('even with the domain proven, an account that already existed is not taken', async () => {
    // Lia tem conta com senha; o Mal controla o DNS de lia.dev e prova o domínio
    const lia = browser()
    await lia('POST', '/api/account/signup', { nome: 'Lia', email: 'lia@lia.dev', senha: '12345678' })
    expect((await enableBadSso('lia.dev')).status).toBe(200)
    expect((await proof(bad, wsBad, 'lia.dev')).dados.provado).toBe(true)
    const v = await badLogin('lia@lia.dev')
    expect(decodeURIComponent(v.headers.get('location') ?? '')).toContain(
      'Sign in with your password and turn on SSO',
    )
    expect(v.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
    // conta nova do domínio provado é criada e é do SSO do Mal
    const fresh = await badLogin('novo@lia.dev')
    expect(fresh.headers.get('location')).toContain(`/w/${wsBad}`)
  })

  test('the person themselves, logged in, links SSO and then signs in through it', async () => {
    // Rita (dona, com senha) ainda não ligou: o SSO do próprio workspace não entra na conta dela
    const a = await start()
    next = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: a.nonce }
    const reject = await rollback(a.state, a.preso)
    expect(decodeURIComponent(reject.headers.get('location') ?? '')).toContain('turn on SSO')

    // sem sessão não liga
    const withoutSession = await app.app.request(`/api/sso/${ws}/link`, { method: 'POST' })
    expect(withoutSession.status).toBe(401)
    // ligar por GET (link ou navegação de outro site) não existe mais: vira login comum e é recusado
    const byGet = await eu('GET', `/api/sso/${ws}/start?ligar=1`)
    const idaGet = new URL(byGet.onde)
    challenge = idaGet.searchParams.get('code_challenge') ?? ''
    next = {
      sub: 'u-rita',
      email: 'rita@acme.com',
      email_verified: true,
      nonce: idaGet.searchParams.get('nonce'),
    }
    const notEnabled = await eu(
      'GET',
      `/api/sso/${ws}/callback?code=abc&state=${idaGet.searchParams.get('state')}`,
    )
    expect(notEnabled.onde).toContain('ligue o SSO')
    // POST vindo de outro site é recusado mesmo com a sessão
    const outsider = await app.app.request(`/api/sso/${ws}/link`, {
      method: 'POST',
      headers: { cookie: eu.cookie(), 'sec-fetch-site': 'cross-site' },
    })
    expect(outsider.status).toBe(403)

    // com a sessão da Rita (aberta no cadastro), mas o provedor confirma outra pessoa: não liga
    const other = await eu('POST', `/api/sso/${ws}/link`)
    expect(other.status).toBe(200)
    const ida1 = new URL(other.dados.url)
    challenge = ida1.searchParams.get('code_challenge') ?? ''
    next = {
      sub: 'u-ze',
      email: 'ze@acme.com',
      email_verified: true,
      nonce: ida1.searchParams.get('nonce'),
    }
    const wrong = await eu('GET', `/api/sso/${ws}/callback?code=abc&state=${ida1.searchParams.get('state')}`)
    expect(wrong.onde).toEndWith('/ajustes/conta?login=failed')
    expect(decodeURIComponent(wrong.cookies)).toContain('mas a sua conta é rita@acme.com')

    const enable = await eu('POST', `/api/sso/${ws}/link`)
    const ida = new URL(enable.dados.url)
    challenge = ida.searchParams.get('code_challenge') ?? ''
    next = {
      sub: 'u-rita',
      email: 'rita@acme.com',
      email_verified: true,
      nonce: ida.searchParams.get('nonce'),
    }
    const enabled = await eu('GET', `/api/sso/${ws}/callback?code=abc&state=${ida.searchParams.get('state')}`)
    expect(enabled.onde).toBe(
      `http://localhost:3000/w/${ws}/ajustes/conta?login=connected`.replace(
        'http://localhost:3000',
        cfg.PUBLIC_URL,
      ),
    )

    // agora o SSO entra na conta da Rita
    const b = await start()
    next = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: b.nonce }
    const entered = await rollback(b.state, b.preso)
    expect(entered.headers.get('location')).toContain(`/w/${ws}`)
    const cookie = (entered.headers.get('set-cookie') ?? '').match(/broto_sessao=[^;]+/)?.[0] ?? ''
    const panel = await app.app.request(`/api/w/${ws}`, { headers: { cookie } })
    expect(((await panel.json()) as Json).cargo).toBe('owner')
    // a ligação é deste workspace: o SSO do Mal com o mesmo sujeito não serve
    const v = await badLogin('rita@acme.com', 'u-rita')
    expect(v.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
  })

  test('workspace that did not prove the account domain does not link SSO to it, even with them as a member', async () => {
    // Rita (acme.com) entra no workspace do Mal, que controla o provedor e afirma o e-mail dela
    const rita = database.personByEmail('rita@acme.com')
    database.addMember(wsBad, rita?.id ?? '', 'member')
    const r = await eu('POST', `/api/sso/${wsBad}/link`)
    expect(r.status).toBe(403)
    expect(r.dados.erro).toContain('Só o workspace que provou o domínio')
    // o próprio Mal (fora.dev, não provado) também não liga
    expect((await bad('POST', `/api/sso/${wsBad}/link`)).status).toBe(403)
  })

  test('return without the cookie of the browser that started does not get in nor spend the state (login CSRF)', async () => {
    const a = await start()
    next = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: a.nonce }
    // o link de volta mandado a outra pessoa: sem cookie, ou com o cookie de outro login
    const withoutCookie = await rollback(a.state, '')
    expect(decodeURIComponent(withoutCookie.headers.get('location') ?? '')).toContain('The sign-in expired')
    const other = await start()
    const swapped = await rollback(a.state, other.preso)
    expect(decodeURIComponent(swapped.headers.get('location') ?? '')).toContain('The sign-in expired')
    // quem começou ainda termina
    challenge = new URL(a.ida).searchParams.get('code_challenge') ?? ''
    const certo = await rollback(a.state, a.preso)
    expect(certo.headers.get('location')).toContain(`/w/${ws}`)
  })

  test('loose domain drops the link; proven again, it is valid again', async () => {
    const sso = (await eu('GET', `/api/w/${ws}`)).dados.workspace.ajustes.sso
    const enterRita = async () => {
      const a = await start()
      next = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: a.nonce }
      return rollback(a.state, a.preso)
    }
    expect(
      (await eu('PATCH', `/api/w/${ws}`, { ajustes: { sso: { ...sso, dominios: ['outro.com'] } } })).status,
    ).toBe(200)
    const fell = await enterRita()
    expect(decodeURIComponent(fell.headers.get('location') ?? '')).toContain(
      'no longer belongs to this workspace',
    )
    expect(fell.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
    // o Zé, criado por este SSO (dona), também não entra
    const a = await start()
    next = { sub: 'u-ze', email: 'ze@acme.com', email_verified: true, nonce: a.nonce }
    expect((await rollback(a.state, a.preso)).headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')

    await eu('PATCH', `/api/w/${ws}`, { ajustes: { sso } })
    expect((await proof(eu, ws, 'acme.com')).dados.provado).toBe(true)
    expect((await enterRita()).headers.get('location')).toContain(`/w/${ws}`)
  })
})

describe('SSO: adjustments from the #689 review (#712)', () => {
  test('two logins in parallel tabs do not cancel each other', async () => {
    const a = await start()
    const b = await start(a.preso)
    expect(a.preso.split('=')[0]).not.toBe(b.preso.split('=')[0])
    next = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: a.nonce }
    const cookies = `${a.preso}; ${b.preso}`
    // o provedor de mentira confere o PKCE do último começo: aponta para o de cada aba
    challenge = a.ida.searchParams.get('code_challenge') ?? ''
    expect((await rollback(a.state, cookies)).headers.get('location')).toContain(`/w/${ws}`)
    next = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: b.nonce }
    challenge = b.ida.searchParams.get('code_challenge') ?? ''
    expect((await rollback(b.state, cookies)).headers.get('location')).toContain(`/w/${ws}`)
    // o cookie de uma aba não serve ao state da outra
    const c = await start()
    const d = await start()
    expect((await rollback(c.state, d.preso)).headers.get('location')).toContain('/entrar?erro=')
  })

  test('the TXT record that vanished frees the domain on the second check; network error does not free it', async () => {
    const list = (await eu('GET', `/api/w/${ws}/sso/domains`)).dados as Json[]
    const x = list.find((y) => y.dominio === 'acme.com')
    const state = async () =>
      ((await eu('GET', `/api/w/${ws}/sso/domains`)).dados as Json[]).find((y) => y.dominio === 'acme.com')
        .provado
    await app.reverificaDominiosSso()
    expect(await state()).toBe(true)
    dns.delete(x.registro)
    await app.reverificaDominiosSso() // 1ª falta: ainda vale
    expect(await state()).toBe(true)
    dns.set(x.registro, [[x.valor]])
    await app.reverificaDominiosSso() // voltou: zera a conta
    dns.delete(x.registro)
    await app.reverificaDominiosSso()
    expect(await state()).toBe(true)
    await app.reverificaDominiosSso() // 2ª falta seguida: solta
    expect(await state()).toBe(false)
    expect(database.ssoDomainOwner('acme.com')).toBeNull()
    // dá para provar de novo
    expect((await proof(eu, ws, 'acme.com')).dados.provado).toBe(true)
  })

  test('two workspaces proving the same domain at once: one proves, the other gets 409', async () => {
    const domain = 'ao-mesmo-tempo.dev'
    const enable = async (name: string) => {
      const who = browser()
      const w = (
        await who('POST', '/api/account/signup', {
          nome: name,
          email: `${name}@fora-${name}.dev`,
          senha: '12345678',
        })
      ).dados.workspaces[0].id as string
      const sso = (await who('GET', `/api/w/${w}`)).dados.workspace.ajustes.sso
      await who('PATCH', `/api/w/${w}`, { ajustes: { sso: { ...sso, dominios: [domain] } } })
      const [x] = (await who('GET', `/api/w/${w}/sso/domains`)).dados as Json[]
      return { quem: who, w, registro: x.registro as string, valor: x.valor as string }
    }
    const a = await enable('ana')
    const b = await enable('bia')
    expect(a.registro).toBe(b.registro)
    dns.set(a.registro, [[a.valor], [b.valor]])
    const [ra, rb] = await Promise.all([
      a.quem('POST', `/api/w/${a.w}/sso/domains/verify`, { dominio: domain }),
      b.quem('POST', `/api/w/${b.w}/sso/domains/verify`, { dominio: domain }),
    ])
    expect([ra.status, rb.status].sort()).toEqual([200, 409])
    const expired = ra.status === 200 ? a.w : b.w
    expect(database.ssoDomainOwner(domain)).toBe(expired)
    // quem perdeu continua sem a prova, mesmo tentando de novo
    const perdeu = ra.status === 200 ? b : a
    expect(
      (await perdeu.quem('POST', `/api/w/${perdeu.w}/sso/domains/verify`, { dominio: domain })).status,
    ).toBe(409)
    expect(database.ssoDomainOwner(domain)).toBe(expired)
  })
})
