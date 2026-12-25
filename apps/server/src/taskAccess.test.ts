import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-task-access-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
})
const apps: ReturnType<typeof createApp>[] = []
let cipher: Awaited<ReturnType<typeof createCipher>>

beforeAll(async () => {
  cipher = await createCipher('z'.repeat(32))
})
afterAll(() => {
  for (const app of apps) app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: test responses, checked with expect
type Json = any

const browser = (app: ReturnType<typeof createApp>) => {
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
  const database = new Db()
  const app = createApp({ config: cfg, db: database, cifra: cipher })
  apps.push(app)
  const ana = browser(app)
  const bia = browser(app)
  const signup = (
    await ana('POST', '/api/account/signup', { nome: 'Ana', email: `ana@${tag}.com`, senha: '12345678' })
  ).dados
  const ws: string = signup.workspaces[0].id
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
  const base = `/api/w/${ws}/tasks`
  const task = (await ana('POST', base, { titulo: 'Fechar o caixa', agenteId: agent.id })).dados
  const free = (await ana('POST', base, { titulo: 'Sem agente' })).dados
  const attempts = async () => [
    (await bia('POST', base, { titulo: 'Outra', agenteId: agent.id })).status,
    (await bia('PATCH', `${base}/${task.id}`, { descricao: 'Outra coisa' })).status,
    (await bia('PATCH', `${base}/${free.id}`, { agenteId: agent.id })).status,
    (await bia('POST', `${base}/${task.id}/comments`, { texto: 'Faz diferente' })).status,
    (await bia('POST', `${base}/${task.id}/start`)).status,
    (await bia('DELETE', `${base}/${task.id}`)).status,
  ]
  const untouched = () => {
    expect(database.task(task.id)).toMatchObject({ descricao: '', estado: 'todo', comentarios: [] })
    expect(database.task(free.id)?.agenteId).toBeNull()
    expect(database.tasks(ws)).toHaveLength(2)
    expect(database.runs(ws, {})).toHaveLength(0)
  }
  return { database, ana, bia, biaId, ws, agent, base, task, free, attempts, untouched }
}

test('someone who does not see the agent cannot touch its tasks', async () => {
  const t = await team('scope')
  t.database.changeMemberView(t.ws, t.biaId, { escopo: 'proprio' })
  expect(await t.attempts()).toEqual([404, 404, 404, 404, 404, 404])
  t.untouched()
})

test('someone without the tasks permission cannot touch tasks', async () => {
  const t = await team('role')
  await t.ana('PATCH', `/api/w/${t.ws}`, { ajustes: { permissoesTodos: ['agentes.conversar'] } })
  expect(await t.attempts()).toEqual([403, 403, 403, 403, 403, 403])
  expect((await t.bia('DELETE', `${t.base}/${t.free.id}`)).status).toBe(403)
  t.untouched()
})

test('someone who cannot talk to the agent cannot instruct it through a task', async () => {
  const t = await team('speech')
  t.database.updateAgent(t.agent.id, { quemFala: { todos: false, pessoas: [], cargos: [] } })
  expect(await t.attempts()).toEqual([403, 403, 403, 403, 403, 403])
  t.untouched()
})

test('archive done skips tasks of agents the person cannot talk to', async () => {
  const t = await team('archive')
  t.database.updateTask(t.task.id, { estado: 'done' })
  t.database.updateTask(t.free.id, { estado: 'done' })
  t.database.updateAgent(t.agent.id, { quemFala: { todos: false, pessoas: [], cargos: [] } })
  expect((await t.bia('POST', `${t.base}/archive-done`)).status).toBe(200)
  expect(t.database.task(t.task.id)?.arquivada).toBe(false)
  expect(t.database.task(t.free.id)?.arquivada).toBe(true)
})

test('starting a task does not write into a conversation the person is not in', async () => {
  const t = await team('private')
  const dm = (await t.ana('POST', `${t.base}/${t.task.id}/start`)).dados.conversaId
  const tied = t.database.createTask({
    workspaceId: t.ws,
    titulo: 'Da conversa',
    agenteId: t.agent.id,
    conversaId: dm,
  })
  const run = await t.bia('POST', `${t.base}/${tied.id}/start`)
  expect(run.status).toBe(201)
  expect(run.dados.conversaId).not.toBe(dm)
})

test("a member cannot rewrite someone else's task for the agent that manages the workspace", async () => {
  const t = await team('manager')
  t.database.updateWorkspace(t.ws, { ajustes: { principalId: t.agent.id } })
  expect((await t.bia('PATCH', `${t.base}/${t.task.id}`, { descricao: 'Outra' })).status).toBe(403)
  expect((await t.bia('POST', `${t.base}/${t.task.id}/comments`, { texto: 'Outra' })).status).toBe(403)
  expect((await t.bia('PATCH', `${t.base}/${t.task.id}`, { estado: 'done' })).status).toBe(200)
  const own = await t.bia('POST', t.base, { titulo: 'Minha', agenteId: t.agent.id })
  expect(own.status).toBe(201)
  expect((await t.bia('PATCH', `${t.base}/${own.dados.id}`, { descricao: 'Ajuste' })).status).toBe(200)
})

test('a member cannot rewrite a task an agent created for the managing agent', async () => {
  const t = await team('unsigned')
  t.database.updateWorkspace(t.ws, { ajustes: { principalId: t.agent.id } })
  const made = t.database.createTask({ workspaceId: t.ws, titulo: 'Do agente', agenteId: t.agent.id })
  expect((await t.bia('PATCH', `${t.base}/${made.id}`, { descricao: 'Outra' })).status).toBe(403)
  expect((await t.bia('POST', `${t.base}/${made.id}/comments`, { texto: 'Outra' })).status).toBe(403)
})

test("a member cannot rewrite their own task while it runs in someone else's name", async () => {
  const t = await team('running')
  t.database.updateWorkspace(t.ws, { ajustes: { principalId: t.agent.id } })
  const own = (await t.bia('POST', t.base, { titulo: 'Minha', agenteId: t.agent.id })).dados
  expect((await t.ana('POST', `${t.base}/${own.id}/start`)).status).toBe(201)
  expect((await t.bia('PATCH', `${t.base}/${own.id}`, { titulo: 'Outra' })).status).toBe(403)
  expect((await t.bia('POST', `${t.base}/${own.id}/comments`, { texto: 'Outra' })).status).toBe(403)
  expect(t.database.task(own.id)?.titulo).toBe('Minha')
})

test('a member with access and permission still works on tasks', async () => {
  const t = await team('allowed')
  expect(await t.attempts()).toEqual([201, 200, 200, 201, 201, 200])
})
