import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { confereItem } from '@broto/engine'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-invite-role-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
})
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)) })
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

const tokenOf = (link: string) => link.split('/convite/')[1] as string

describe('the role an invitation gives', () => {
  let owner: Awaited<ReturnType<typeof signUp>>
  let inviter: Awaited<ReturnType<typeof signUp>>
  let admin: Awaited<ReturnType<typeof signUp>>
  let ws = ''

  const invite = (who: typeof owner, email: string, cargo: 'admin' | 'member') =>
    who.session('POST', `/api/w/${ws}/invites`, { email, cargo })

  const join = async (name: string, email: string, cargo: 'admin' | 'member') => {
    const r = await invite(owner, email, cargo)
    return signUp(name, email, tokenOf(r.data.link))
  }

  beforeAll(async () => {
    owner = await signUp('Rita', 'rita@acme.com')
    ws = owner.ws
    inviter = await join('Caio', 'caio@acme.com', 'member')
    admin = await join('Ana', 'ana@acme.com', 'admin')
    const role = await owner.session('POST', `/api/w/${ws}/roles`, {
      nome: 'Hiring',
      permissoes: ['pessoas.convidar', 'workspace.ajustes'],
    })
    expect(role.status).toBeLessThan(300)
    const id = database.teamRoles(ws).find((r) => r.nome === 'Hiring')?.id
    await owner.session('PATCH', `/api/w/${ws}/members/${inviter.id}`, { cargos: [id] })
  })

  test('a member who can invite cannot invite an admin', async () => {
    const r = await invite(inviter, 'new@acme.com', 'admin')
    expect(r.status).toBe(403)
    expect(database.invites(ws).some((i) => i.email === 'new@acme.com')).toBe(false)
  })

  test('the same member still invites a member', async () => {
    expect((await invite(inviter, 'bia@acme.com', 'member')).status).toBe(201)
  })

  test('an admin invites an admin', async () => {
    expect((await invite(admin, 'leo@acme.com', 'admin')).status).toBe(201)
  })

  test('a proposed invitation follows the same rule', () => {
    const item = { tipo: 'convidar_pessoa', dados: { email: 'x@acme.com', cargo: 'admin' } } as const
    const workspace = database.workspace(ws)
    if (!workspace) throw new Error('no workspace')
    expect(() => confereItem(database, workspace, item, inviter.id)).toThrow('admin')
    expect(() => confereItem(database, workspace, item, admin.id)).not.toThrow()
  })

  test('admin invitations are listed only for owners and admins', async () => {
    await invite(owner, 'eva@acme.com', 'admin')
    const seen = await inviter.session('GET', `/api/w/${ws}/people`)
    expect(seen.data.convites.map((i: { cargo: string }) => i.cargo)).not.toContain('admin')
    expect(seen.data.convites.length).toBeGreaterThan(0)
    const all = await admin.session('GET', `/api/w/${ws}/people`)
    expect(all.data.convites.map((i: { email: string }) => i.email)).toContain('eva@acme.com')
  })

  test('an invitation already open joins as member if its author cannot give the role', async () => {
    const old = database.createInvite({
      workspaceId: ws,
      email: 'old@acme.com',
      cargo: 'admin',
      criadoPor: inviter.id,
    })
    const joined = await signUp('Old', 'old@acme.com', old.token)
    expect(database.role(ws, joined.id)).toBe('member')
  })

  test('a member with workspace settings cannot make admin the default role of company login', async () => {
    const sso = database.workspace(ws)?.ajustes.sso
    const r = await inviter.session('PATCH', `/api/w/${ws}`, {
      ajustes: { sso: { ...sso, cargoPadrao: 'admin' } },
    })
    expect(r.status).toBe(403)
    expect(database.workspace(ws)?.ajustes.sso.cargoPadrao).toBe('member')
  })
})
