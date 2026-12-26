import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-company-login-assign-')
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

describe('what company login settings may assign', () => {
  let owner: Awaited<ReturnType<typeof signUp>>
  let settings: Awaited<ReturnType<typeof signUp>>
  let ws = ''
  let strong = ''
  let weak = ''
  let department = ''

  const role = async (nome: string, permissoes: string[]) => {
    await owner.session('POST', `/api/w/${ws}/roles`, { nome, permissoes })
    return database.teamRoles(ws).find((r) => r.nome === nome)?.id as string
  }
  const groups = () => database.workspace(ws)?.ajustes.sso.grupos ?? []
  const save = (who: typeof owner, grupos: ReturnType<typeof groups>) =>
    who.session('PATCH', `/api/w/${ws}`, {
      ajustes: { sso: { ...database.workspace(ws)?.ajustes.sso, grupos } },
    })
  const toRole = (grupo: string, cargoTimeId: string) => ({ grupo, cargoTimeId, setorId: null })

  const member = async (name: string, permissoes: string[]) => {
    const email = `${name}@acme.com`
    const r = await owner.session('POST', `/api/w/${ws}/invites`, { email, cargo: 'member' })
    const who = await signUp(name, email, (r.data.link as string).split('/convite/')[1])
    const id = await role(`role-${name}`, permissoes)
    await owner.session('PATCH', `/api/w/${ws}/members/${who.id}`, { cargos: [id] })
    return who
  }

  beforeAll(async () => {
    owner = await signUp('Rita', 'rita@acme.com')
    ws = owner.ws
    strong = await role('Keys', ['cofre.gerenciar'])
    settings = await member('caio', ['workspace.ajustes'])
    weak = await role('Same', ['workspace.ajustes'])
    department = database.createDepartment(ws, { nome: 'Finance', cor: 'bleu' }).id
  })

  test('settings alone cannot map a group to a role or a department', async () => {
    expect((await save(settings, [toRole('all', weak)])).status).toBe(403)
    expect((await save(settings, [{ grupo: 'all', cargoTimeId: null, setorId: department }])).status).toBe(
      403,
    )
    expect(groups()).toEqual([])
  })

  test('settings alone cannot create a provisioning token', async () => {
    expect((await settings.session('POST', `/api/w/${ws}/scim/token`)).status).toBe(403)
  })

  test('managing people still does not allow a role beyond your own permissions', async () => {
    const lead = await member('lia', ['workspace.ajustes', 'pessoas.gerenciar'])
    expect((await save(lead, [toRole('all', strong)])).status).toBe(403)
    expect((await save(lead, [toRole('all', 'missing')])).status).toBe(404)
    expect((await save(lead, [toRole('all', weak)])).status).toBe(200)
  })

  test('an owner maps any role, and a mapping already there does not block other saves', async () => {
    expect((await save(owner, [toRole('finance', strong)])).status).toBe(200)
    expect((await save(settings, [toRole('finance', strong)])).status).toBe(200)
    expect((await save(settings, [toRole('everyone', strong)])).status).toBe(403)
    expect((await save(settings, [])).status).toBe(200)
  })
})
