import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-memory-access-')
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

// biome-ignore lint/suspicious/noExplicitAny: test responses, checked with expect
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
    return {
      status: r.status,
      dados: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() : null,
    }
  }
}

async function team(tag: string) {
  const ana = browser()
  const bia = browser()
  const ws: string = (
    await ana('POST', '/api/account/signup', { nome: 'Ana', email: `ana@${tag}.com`, senha: '12345678' })
  ).dados.workspaces[0].id
  const invite = await ana('POST', `/api/w/${ws}/invites`, { email: `bia@${tag}.com` })
  const biaId: string = (
    await bia('POST', '/api/account/signup', {
      nome: 'Bia',
      email: `bia@${tag}.com`,
      senha: '12345678',
      convite: invite.dados.link.split('/convite/')[1],
    })
  ).dados.pessoa.id
  const department = database.createDepartment(ws, { nome: 'Financeiro', cor: 'verde' })
  const agent = database.createAgent(ws, {
    nome: 'Otto',
    funcao: 'Financeiro',
    cor: 'verde',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
    setorId: department.id,
  })
  const base = `/api/w/${ws}`
  const memories = `${base}/agents/${agent.id}/memories`
  const memory = (await ana('POST', memories, { texto: 'Caixa fecha na sexta' })).dados
  const attempts = async () => [
    (await bia('POST', memories, { texto: 'Caixa fecha na segunda' })).status,
    (await bia('PATCH', `${base}/memories/${memory.id}`, { texto: 'Outra coisa' })).status,
    (await bia('DELETE', `${base}/memories/${memory.id}`)).status,
    (await bia('POST', `${base}/agents/${agent.id}/memory/organize`)).status,
  ]
  const untouched = () => {
    expect(database.memories(agent.id).map((m) => m.texto)).toEqual(['Caixa fecha na sexta'])
  }
  return { bia, ws, biaId, agent, base, memories, memory, attempts, untouched }
}

const editorRole = (t: Awaited<ReturnType<typeof team>>) => {
  const role = database.createTeamRole(t.ws, {
    nome: 'Editor',
    cor: 'verde',
    descricao: '',
    permissoes: ['agentes.editar', 'memoria.revisar'],
  })
  database.changeMemberRoles(t.ws, t.biaId, [role.id])
}

test('someone who does not see the agent cannot touch its memory', async () => {
  const t = await team('scope')
  editorRole(t)
  database.changeMemberView(t.ws, t.biaId, { escopo: 'proprio' })
  expect(await t.attempts()).toEqual([404, 404, 404, 404])
  t.untouched()
})

test('someone who cannot talk to the agent cannot touch its memory', async () => {
  const t = await team('speech')
  editorRole(t)
  database.updateAgent(t.agent.id, { quemFala: { todos: false, pessoas: [], cargos: [] } })
  expect(await t.attempts()).toEqual([403, 403, 403, 403])
  t.untouched()
})

test('a member who looks after the agent still manages memory', async () => {
  const t = await team('allowed')
  editorRole(t)
  expect((await t.bia('POST', t.memories, { texto: 'Nota' })).status).toBe(201)
  expect((await t.bia('PATCH', `${t.base}/memories/${t.memory.id}`, { texto: 'Nova' })).status).toBe(200)
  expect((await t.bia('DELETE', `${t.base}/memories/${t.memory.id}`)).status).toBe(200)
})
