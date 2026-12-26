import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-routine-access-')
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
  const base = `/api/w/${ws}/routines`
  const fields = { agenteId: agent.id, nome: 'Fechamento', quando: '0 9 * * *', instrucao: 'Feche o caixa' }
  const routine = (await ana('POST', base, fields)).dados
  const attempts = async () => [
    (await bia('POST', base, fields)).status,
    (await bia('PATCH', `${base}/${routine.id}`, { instrucao: 'Outra coisa' })).status,
    (await bia('POST', `${base}/${routine.id}/run`)).status,
    (await bia('DELETE', `${base}/${routine.id}`)).status,
  ]
  const untouched = () => {
    expect(database.routine(routine.id)?.instrucao).toBe('Feche o caixa')
    expect(database.routines(ws)).toHaveLength(1)
    expect(database.runs(ws, { rotinaId: routine.id })).toHaveLength(0)
  }
  return { ana, bia, ws, biaId, agent, base, routine, fields, attempts, untouched }
}

test('someone who does not see the agent cannot touch its routines', async () => {
  const t = await team('scope')
  database.changeMemberView(t.ws, t.biaId, { escopo: 'proprio' })
  expect(await t.attempts()).toEqual([404, 404, 404, 404])
  t.untouched()
})

test('someone without the routines permission cannot touch routines', async () => {
  const t = await team('role')
  const settings = await t.ana('PATCH', `/api/w/${t.ws}`, {
    ajustes: { permissoesTodos: ['agentes.conversar'] },
  })
  expect(settings.status).toBe(200)
  expect(await t.attempts()).toEqual([403, 403, 403, 403])
  t.untouched()
})

test('someone who cannot talk to the agent cannot instruct it through a routine', async () => {
  const t = await team('speech')
  database.updateAgent(t.agent.id, { quemFala: { todos: false, pessoas: [], cargos: [] } })
  expect(await t.attempts()).toEqual([403, 403, 403, 403])
  t.untouched()
})

test('a member who looks after the agent still manages routines, without seeing the address', async () => {
  const t = await team('allowed')
  database.updateAgent(t.agent.id, { responsavelId: t.biaId })
  const edited = await t.bia('PATCH', `${t.base}/${t.routine.id}`, { nome: 'Caixa do dia' })
  expect(edited.status).toBe(200)
  expect(edited.dados.token).toBeNull()
  expect((await t.bia('POST', `${t.base}/${t.routine.id}/run`)).status).toBe(200)
  expect((await t.bia('DELETE', `${t.base}/${t.routine.id}`)).status).toBe(200)
})
