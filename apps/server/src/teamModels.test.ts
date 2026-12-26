import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-modelos-time-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(path, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const type = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: type.includes('json') ? await r.json() : await r.text() }
  }
}

const owner = browser()
const member = browser()
let ws = ''

beforeAll(async () => {
  ws = (await owner('POST', '/api/account/signup', { nome: 'Rita', email: 'rita@m.com', senha: '12345678' }))
    .dados.workspaces[0].id
  const cv = await owner('POST', `/api/w/${ws}/invites`, { email: 'bia@m.com' })
  await member('POST', '/api/account/signup', {
    nome: 'Bia',
    email: 'bia@m.com',
    senha: '12345678',
    convite: cv.dados.link.split('/convite/')[1],
  })
})

const agents = async () => (await owner('GET', `/api/w/${ws}/agents`)).dados as Json[]
const departments = () => database.departments(ws)

describe('team from a template', () => {
  const request = {
    department: 'Desenvolvimento',
    members: [
      { template: 'Paula', name: 'Paula', role: 'Gerente de produto' },
      { template: 'Teo', name: 'Davi' },
    ],
  }

  test('a member cannot list nor create', async () => {
    expect((await member('GET', `/api/w/${ws}/team-templates`)).status).toBe(403)
    expect((await member('POST', `/api/w/${ws}/team-templates/desenvolvimento`, request)).status).toBe(403)
  })

  test('creates the department and the chosen people, all in the history', async () => {
    const r = await owner('POST', `/api/w/${ws}/team-templates/desenvolvimento`, request)
    expect(r.status).toBe(201)
    const department = departments().find((s) => s.nome === 'Desenvolvimento')
    const fresh = (await agents()).filter((a) => a.setorId === department?.id)
    expect(fresh.map((a) => a.nome).sort()).toEqual(['Davi', 'Paula'])
    const h = (await owner('GET', `/api/w/${ws}/changes`)).dados as Json[]
    expect(h.filter((m) => m.acao === 'criar' && ['agente', 'setor'].includes(m.alvoTipo))).toHaveLength(3)
    expect((await owner('GET', `/api/w/${ws}/team-templates`)).dados.names).toContain('Davi')
  })

  test('a taken name changes nothing', async () => {
    const before = (await agents()).length
    const r = await owner('POST', `/api/w/${ws}/team-templates/atendimento`, {
      department: 'Atendimento',
      members: [
        { template: 'Lia', name: 'Lia' },
        { template: 'Ana', name: 'davi' },
      ],
    })
    expect(r.status).toBe(409)
    expect((await agents()).length).toBe(before)
    expect(departments().some((s) => s.nome === 'Atendimento')).toBe(false)
  })

  test('refuses an unknown template and a job title as name', async () => {
    expect((await owner('POST', `/api/w/${ws}/team-templates/nada`, request)).status).toBe(404)
    const r = await owner('POST', `/api/w/${ws}/team-templates/marketing`, {
      department: 'Marketing',
      members: [{ template: 'Max', name: 'Agent 2' }],
    })
    expect(r.status).toBe(400)
  })
})
