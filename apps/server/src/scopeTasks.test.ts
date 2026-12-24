import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-tarefas-escopo-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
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
      method: method,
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

test('archive done only takes tasks in the scope of the requester (#700)', async () => {
  const ana = browser()
  const bia = browser()
  const ws: string = (
    await ana('POST', '/api/account/signup', { nome: 'Ana', email: 'ana@acme.com', senha: '12345678' })
  ).dados.workspaces[0].id
  const cv = await ana('POST', `/api/w/${ws}/invites`, { email: 'bia@acme.com' })
  const biaId: string = (
    await bia('POST', '/api/account/signup', {
      nome: 'Bia',
      email: 'bia@acme.com',
      senha: '12345678',
      convite: cv.dados.link.split('/convite/')[1],
    })
  ).dados.pessoa.id

  const department = database.createDepartment(ws, { nome: 'Financeiro', cor: 'verde' })
  const otto = database.createAgent(ws, {
    nome: 'Otto',
    funcao: 'Financeiro',
    cor: 'verde',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
    setorId: department.id,
  })
  database.changeMemberView(ws, biaId, { escopo: 'proprio' })

  const foreign = database.createTask({
    workspaceId: ws,
    titulo: 'fechar o caixa',
    agenteId: otto.id,
    estado: 'done',
  })
  const drop = database.createTask({ workspaceId: ws, titulo: 'sem agente', estado: 'done' })

  // Bia não vê o Otto: a tarefa dele nem aparece para ela
  const list = await bia('GET', `/api/w/${ws}/tasks`)
  expect(list.dados.map((t: Json) => t.id)).not.toContain(foreign.id)

  expect((await bia('POST', `/api/w/${ws}/tasks/archive-done`)).status).toBe(200)
  expect(database.task(foreign.id)?.arquivada).toBe(false)
  expect(database.task(drop.id)?.arquivada).toBe(true)

  // quem vê tudo arquiva o resto
  expect((await ana('POST', `/api/w/${ws}/tasks/archive-done`)).status).toBe(200)
  expect(database.task(foreign.id)?.arquivada).toBe(true)
})
