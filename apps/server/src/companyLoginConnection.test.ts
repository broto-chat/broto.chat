import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-company-login-connection-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
})
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({
    config: cfg,
    db: database,
    cifra: await createCipher('z'.repeat(32)),
    txt: async () => [],
  })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown) => {
    const r = await app.app.request(path, {
      method,
      headers: { 'content-type': 'application/json', 'accept-language': 'en', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, data: (await r.json()) as Record<string, any> }
  }
}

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

describe('who changes the company login connection', () => {
  let owner: Awaited<ReturnType<typeof signUp>>
  let settings: Awaited<ReturnType<typeof signUp>>
  let admin: Awaited<ReturnType<typeof signUp>>
  let ws = ''

  const sso = () => database.workspace(ws)!.ajustes.sso
  const save = (who: typeof owner, change: Record<string, unknown>) =>
    who.session('PATCH', `/api/w/${ws}`, { ajustes: { sso: { ...sso(), ...change } } })

  const invited = async (name: string, cargo: 'admin' | 'member') => {
    const email = `${name}@acme.com`
    const r = await owner.session('POST', `/api/w/${ws}/invites`, { email, cargo })
    return signUp(name, email, (r.data.link as string).split('/convite/')[1])
  }

  beforeAll(async () => {
    owner = await signUp('Rita', 'rita@acme.com')
    ws = owner.ws
    settings = await invited('caio', 'member')
    admin = await invited('lia', 'admin')
    await owner.session('POST', `/api/w/${ws}/roles`, { nome: 'Settings', permissoes: ['workspace.ajustes'] })
    const role = database.teamRoles(ws).find((r) => r.nome === 'Settings')!.id
    await owner.session('PATCH', `/api/w/${ws}/members/${settings.id}`, { cargos: [role] })
    const set = await save(owner, {
      emissor: 'https://id.acme.com',
      clienteId: 'broto',
      dominios: ['acme.com'],
    })
    expect(set.status).toBe(200)
  })

  const saml = { entrada: 'https://id.other.com/sso', emissor: '', certificado: 'abc' }

  test('workspace settings alone cannot change the connection', async () => {
    const before = sso()
    for (const change of [
      { ativo: true },
      { protocolo: 'saml' },
      { emissor: 'https://id.other.com' },
      { clienteId: 'other' },
      { saml },
      { dominios: ['acme.com', 'other.com'] },
      { dominios: [] },
    ])
      expect((await save(settings, change)).status).toBe(403)
    expect(sso()).toEqual(before)
  })

  test('workspace settings alone cannot touch the client secret or prove a domain', async () => {
    const secret = await settings.session('PUT', `/api/w/${ws}/sso/secret`, { valor: 'x' })
    expect(secret.status).toBe(403)
    const removed = await settings.session('PUT', `/api/w/${ws}/sso/secret`, { valor: '' })
    expect(removed.status).toBe(403)
    const proof = await settings.session('POST', `/api/w/${ws}/sso/domains/verify`, { dominio: 'acme.com' })
    expect(proof.status).toBe(403)
  })

  test('the other login settings still save', async () => {
    expect((await save(settings, {})).status).toBe(200)
    expect((await save(settings, { exigir: true, provisionar: false })).status).toBe(200)
    expect(sso().provisionar).toBe(false)
  })

  test('an admin and an owner change the connection', async () => {
    expect((await save(admin, { clienteId: 'by-admin' })).status).toBe(200)
    expect((await admin.session('PUT', `/api/w/${ws}/sso/secret`, { valor: 'x' })).status).toBe(200)
    expect((await save(owner, { clienteId: 'broto' })).status).toBe(200)
  })
})
