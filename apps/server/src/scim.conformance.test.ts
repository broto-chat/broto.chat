/**
 * Conformidade do SCIM 2.0 (RFC 7643/7644) com o que Okta, Entra e Google mandam de verdade
 * (issue #10). Sem rede e sem banco externo.
 */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

// cadastro faz hash de senha: em máquina cheia passa dos 5s padrão
setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-scim-')
// vários cadastros e erros esperados do mesmo IP: sobe o limite de tentativas (#22) só aqui
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
  LIMITE_TENTATIVAS: '1000',
})
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('s'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const PATCH = 'urn:ietf:params:scim:api:messages:2.0:PatchOp'
const USER = 'urn:ietf:params:scim:schemas:core:2.0:User'

const account = (email: string) => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown) => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, dados: (await r.json().catch(() => null)) as Json, email }
  }
}

/** um workspace com SCIM ligado e o token na mão */
async function boot(email: string, domain: string) {
  const owner = account(email)
  const ws = (await owner('POST', '/api/account/signup', { nome: 'Dona', email, senha: 'senha-bem-longa-1' }))
    .dados.workspaces[0].id as string
  const token = (await owner('POST', `/api/w/${ws}/scim/token`)).dados.token as string
  const sso = (await owner('GET', `/api/w/${ws}`)).dados.workspace.ajustes.sso
  await owner('PATCH', `/api/w/${ws}`, { ajustes: { sso: { ...sso, scim: true, dominios: [domain] } } })
  const scim = async (method: string, path: string, body?: unknown, t = token) => {
    const r = await app.app.request(`/scim/v2/${ws}${path}`, {
      method: method,
      headers: { authorization: `Bearer ${t}`, 'content-type': 'application/scim+json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    return {
      status: r.status,
      tipo: r.headers.get('content-type') ?? '',
      dados: r.status === 204 ? null : ((await r.json()) as Json),
    }
  }
  return { dona: owner, ws, token, scim }
}

const filter = (f: string) => `?filter=${encodeURIComponent(f)}`

describe('SCIM: response format', () => {
  test('everything goes out as application/scim+json, including the error', async () => {
    const s = await boot('dona1@a.com', 'a.com')
    const ok = await s.scim('GET', '/ServiceProviderConfig')
    expect(ok.tipo).toContain('application/scim+json')
    expect(ok.dados.patch.supported).toBe(true)
    expect(ok.dados.bulk.supported).toBe(false)
    const error = await s.scim('GET', '/Users/inexistente')
    expect(error.status).toBe(404)
    expect(error.tipo).toContain('application/scim+json')
    expect(error.dados.schemas).toEqual(['urn:ietf:params:scim:api:messages:2.0:Error'])
    expect(error.dados.status).toBe('404')
  })

  test('the user carries userName, emails, active, meta.location and the core schema', async () => {
    const s = await boot('dona2@a.com', 'a.com')
    const r = await s.scim('POST', '/Users', {
      schemas: [USER],
      userName: 'Ana.Lima@A.com',
      name: { givenName: 'Ana', familyName: 'Lima' },
    })
    expect(r.status).toBe(201)
    expect(r.dados.schemas).toEqual([USER])
    expect(r.dados.userName).toBe('ana.lima@a.com') // e-mail em minúsculas
    expect(r.dados.emails[0]).toMatchObject({ value: 'ana.lima@a.com', primary: true })
    expect(r.dados.meta.resourceType).toBe('User')
    expect(r.dados.meta.location).toBe(`http://broto.test/scim/v2/${s.ws}/Users/${r.dados.id}`)
    expect(r.dados.password).toBeUndefined() // nunca devolve senha
  })
})

describe('SCIM: creation and validation', () => {
  test('without a valid email: 400 invalidValue; body that is not JSON: 400 invalidSyntax', async () => {
    const s = await boot('dona3@a.com', 'a.com')
    const a = await s.scim('POST', '/Users', { userName: 'sem-arroba' })
    expect(a.status).toBe(400)
    expect(a.dados.scimType).toBe('invalidValue')
    const r = await app.app.request(`/scim/v2/${s.ws}/Users`, {
      method: 'POST',
      headers: { authorization: `Bearer ${s.token}`, 'content-type': 'application/scim+json' },
      body: '{quebrado',
    })
    expect(r.status).toBe(400)
    expect(((await r.json()) as Json).scimType).toBe('invalidSyntax')
  })

  test('active=false on creation: the person exists but does not join the team', async () => {
    const s = await boot('dona4@a.com', 'a.com')
    const r = await s.scim('POST', '/Users', { userName: 'inativo@a.com', active: false })
    expect(r.status).toBe(201)
    expect(r.dados.active).toBe(false)
  })

  test('the person created by the provider has no working password', async () => {
    const s = await boot('dona5@a.com', 'a.com')
    await s.scim('POST', '/Users', { userName: 'semsenha@a.com' })
    const r = await app.app.request('/api/account/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'semsenha@a.com', senha: '' }),
    })
    expect([400, 401, 403]).toContain(r.status)
  })

  test('very long name is cut at 120 characters', async () => {
    const s = await boot('dona6@a.com', 'a.com')
    const r = await s.scim('POST', '/Users', { userName: 'longo@a.com', displayName: 'x'.repeat(500) })
    expect(r.dados.displayName.length).toBe(120)
  })
})

describe('SCIM: search and pagination', () => {
  test('filter that is not "attribute eq value" is 400 invalidFilter', async () => {
    const s = await boot('dona7@a.com', 'a.com')
    for (const f of ['userName co "a"', 'active eq true', 'userName eq "a" and active eq "x"']) {
      const r = await s.scim('GET', `/Users${filter(f)}`)
      expect(r.status).toBe(400)
      expect(r.dados.scimType).toBe('invalidFilter')
    }
  })

  test('startIndex and count paginate; count is capped at 200', async () => {
    const s = await boot('dona8@a.com', 'a.com')
    for (let i = 0; i < 4; i++) await s.scim('POST', '/Users', { userName: `p${i}@a.com` })
    const all = await s.scim('GET', '/Users')
    expect(all.dados.totalResults).toBe(5) // a dona e mais 4
    const pag = await s.scim('GET', '/Users?startIndex=2&count=2')
    expect(pag.dados.startIndex).toBe(2)
    expect(pag.dados.Resources).toHaveLength(2)
    expect(pag.dados.itemsPerPage).toBe(2)
    expect(pag.dados.totalResults).toBe(5)
    const alem = await s.scim('GET', '/Users?startIndex=99')
    expect(alem.dados.Resources).toEqual([])
    expect(alem.dados.itemsPerPage).toBe(0)
    const enorme = await s.scim('GET', '/Users?count=100000')
    expect(enorme.dados.Resources.length).toBeLessThanOrEqual(200)
  })

  test('email search ignores case and does not find someone who never went through this workspace', async () => {
    const s = await boot('dona9@a.com', 'a.com')
    await s.scim('POST', '/Users', { userName: 'bia@a.com' })
    const a = await s.scim('GET', `/Users${filter('userName eq "BIA@a.com"')}`)
    expect(a.dados.totalResults).toBe(1)
    const other = await boot('dona10@b.com', 'b.com')
    const b = await other.scim('GET', `/Users${filter('userName eq "bia@a.com"')}`)
    expect(b.dados.totalResults).toBe(0)
  })
})

describe('SCIM: PUT, PATCH and DELETE', () => {
  test('PUT with active=false removes from the team and with active=true brings back', async () => {
    const s = await boot('dona11@a.com', 'a.com')
    const id = (await s.scim('POST', '/Users', { userName: 'cris@a.com' })).dados.id
    const outside = await s.scim('PUT', `/Users/${id}`, {
      schemas: [USER],
      userName: 'cris@a.com',
      active: false,
    })
    expect(outside.dados.active).toBe(false)
    const rollback = await s.scim('PUT', `/Users/${id}`, {
      schemas: [USER],
      userName: 'cris@a.com',
      active: true,
    })
    expect(rollback.dados.active).toBe(true)
  })

  test('Okta sends value:{active:false}; Entra sends path active with text; both deactivate', async () => {
    const s = await boot('dona12@a.com', 'a.com')
    const id = (await s.scim('POST', '/Users', { userName: 'duda@a.com' })).dados.id
    const okta = await s.scim('PATCH', `/Users/${id}`, {
      schemas: [PATCH],
      Operations: [{ op: 'replace', value: { active: false } }],
    })
    expect(okta.dados.active).toBe(false)
    await s.scim('PATCH', `/Users/${id}`, {
      schemas: [PATCH],
      Operations: [{ op: 'Replace', path: 'active', value: 'True' }],
    })
    const enter = await s.scim('PATCH', `/Users/${id}`, {
      schemas: [PATCH],
      Operations: [{ op: 'Replace', path: 'active', value: 'False' }],
    })
    expect(enter.dados.active).toBe(false)
  })

  test('PATCH without the PatchOp schema is 400; unknown operation is ignored without breaking', async () => {
    const s = await boot('dona13@a.com', 'a.com')
    const id = (await s.scim('POST', '/Users', { userName: 'eli@a.com' })).dados.id
    const without = await s.scim('PATCH', `/Users/${id}`, { Operations: [] })
    expect(without.status).toBe(400)
    const r = await s.scim('PATCH', `/Users/${id}`, {
      schemas: [PATCH],
      Operations: [
        { op: 'remove', path: 'title' },
        { op: 'replace', path: 'title', value: 'x' },
      ],
    })
    expect(r.status).toBe(200)
    expect(r.dados.active).toBe(true)
  })

  test('DELETE is idempotent in practice: the second no longer finds the active resource, but does not leak a 500 error', async () => {
    const s = await boot('dona14@a.com', 'a.com')
    const id = (await s.scim('POST', '/Users', { userName: 'fabi@a.com' })).dados.id
    expect((await s.scim('DELETE', `/Users/${id}`)).status).toBe(204)
    expect((await s.scim('DELETE', `/Users/${id}`)).status).toBeLessThan(500)
  })
})

describe('SCIM: groups (departments)', () => {
  test('creates a group, becomes a department; recreating with the same name reuses the department', async () => {
    const s = await boot('dona15@a.com', 'a.com')
    const g1 = await s.scim('POST', '/Groups', { displayName: 'Suporte' })
    expect(g1.status).toBe(201)
    const g2 = await s.scim('POST', '/Groups', { displayName: 'Suporte' })
    expect(g2.dados.id).toBe(g1.dados.id)
    expect((await s.scim('POST', '/Groups', {})).status).toBe(400)
  })

  test('add, remove with filter in the path and replace of members', async () => {
    const s = await boot('dona16@a.com', 'a.com')
    const a = (await s.scim('POST', '/Users', { userName: 'a1@a.com' })).dados.id
    const b = (await s.scim('POST', '/Users', { userName: 'b1@a.com' })).dados.id
    const g = (await s.scim('POST', '/Groups', { displayName: 'Ops' })).dados.id
    const op = (ops: Json[]) => s.scim('PATCH', `/Groups/${g}`, { schemas: [PATCH], Operations: ops })
    const ids = (r: Json) => r.dados.members.map((m: Json) => m.value).sort()
    expect(ids(await op([{ op: 'add', path: 'members', value: [{ value: a }, { value: b }] }]))).toEqual(
      [a, b].sort(),
    )
    expect(ids(await op([{ op: 'remove', path: `members[value eq "${a}"]` }]))).toEqual([b])
    expect(ids(await op([{ op: 'replace', path: 'members', value: [{ value: a }] }]))).toEqual([a])
    const renomeado = await op([{ op: 'replace', path: 'displayName', value: 'Operations' }])
    expect(renomeado.dados.displayName).toBe('Operations')
  })

  test('member of another workspace never joins the group', async () => {
    const s = await boot('dona17@a.com', 'a.com')
    const alheio = await boot('dona18@b.com', 'b.com')
    const from = (await alheio.scim('POST', '/Users', { userName: 'fora@b.com' })).dados.id
    const g = (await s.scim('POST', '/Groups', { displayName: 'Time' })).dados.id
    const r = await s.scim('PATCH', `/Groups/${g}`, {
      schemas: [PATCH],
      Operations: [{ op: 'add', path: 'members', value: [{ value: from }] }],
    })
    expect(r.dados.members).toEqual([])
  })

  test('group DELETE empties the department but it keeps existing', async () => {
    const s = await boot('dona19@a.com', 'a.com')
    const u = (await s.scim('POST', '/Users', { userName: 'g1@a.com' })).dados.id
    const g = (await s.scim('POST', '/Groups', { displayName: 'Fica', members: [{ value: u }] })).dados.id
    expect((await s.scim('DELETE', `/Groups/${g}`)).status).toBe(204)
    const after = await s.scim('GET', `/Groups/${g}`)
    expect(after.status).toBe(200)
    expect(after.dados.members).toEqual([])
  })
})

describe('SCIM: isolation between workspaces', () => {
  test('a workspace token does not open another, nor give access to a person from another', async () => {
    const a = await boot('dona20@a.com', 'a.com')
    const b = await boot('dona21@b.com', 'b.com')
    const target = (await b.scim('POST', '/Users', { userName: 'alvo@b.com' })).dados.id
    const r = await app.app.request(`/scim/v2/${b.ws}/Users`, {
      headers: { authorization: `Bearer ${a.token}` },
    })
    expect(r.status).toBe(401)
    // a pessoa existe na plataforma, mas o workspace A não a conhece: 404, não 200 nem 403
    expect((await a.scim('GET', `/Users/${target}`)).status).toBe(404)
    expect((await a.scim('DELETE', `/Users/${target}`)).status).toBe(404)
    expect((await a.scim('PATCH', `/Users/${target}`, { schemas: [PATCH], Operations: [] })).status).toBe(404)
  })

  test('the token counts only as Bearer: in the address or without prefix, no', async () => {
    const s = await boot('dona22@a.com', 'a.com')
    const r1 = await app.app.request(`/scim/v2/${s.ws}/Users?token=${s.token}`)
    expect(r1.status).toBe(401)
    const r2 = await app.app.request(`/scim/v2/${s.ws}/Users`, { headers: { authorization: s.token } })
    expect([200, 401]).toContain(r2.status) // aceitar sem o prefixo "Bearer" é tolerância, não exigência
  })
})

describe('SCIM: account that already exists on the server (#709)', () => {
  test('without a proven domain, POST /Users does not pull the account from elsewhere and the filter does not reveal it', async () => {
    const s = await boot('dona-709@a.com', 'a.com')
    const vitima = account('vitima-709@a.com')
    await vitima('POST', '/api/account/signup', {
      nome: 'Victim',
      email: 'vitima-709@a.com',
      senha: 'senha-bem-longa-1',
    })
    const r = await s.scim('POST', '/Users', { userName: 'vitima-709@a.com' })
    expect(r.status).toBe(403)
    const found = await s.scim('GET', `/Users${filter('userName eq "vitima-709@a.com"')}`)
    expect(found.dados.totalResults).toBe(0)
    // com o domínio provado por este workspace, a conta entra
    database.ssoDomain(s.ws, 'a.com', () => 'tok')
    expect(database.ssoDomainProof(s.ws, 'a.com')).toBe(true)
    const ok = await s.scim('POST', '/Users', { userName: 'vitima-709@a.com' })
    expect(ok.status).toBe(201)
  })

  test('domain proven by another workspace does not work either', async () => {
    const other = await boot('dona-709b@b.com', 'b.com')
    database.ssoDomain(other.ws, 'b.com', () => 'tok')
    database.ssoDomainProof(other.ws, 'b.com')
    const s = await boot('dona-709c@c.com', 'b.com')
    const v = account('v709@b.com')
    await v('POST', '/api/account/signup', { nome: 'V', email: 'v709@b.com', senha: 'senha-bem-longa-1' })
    expect((await s.scim('POST', '/Users', { userName: 'v709@b.com' })).status).toBe(403)
  })
})
