import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-caixa-escopo-')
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

test('B inbox does not show delivery, review or wiki of an agent and department B does not see (#677)', async () => {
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
  const agent = database.createAgent(ws, {
    nome: 'Otto',
    funcao: 'Financeiro',
    cor: 'verde',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
    setorId: department.id,
  })
  database.changeMemberView(ws, biaId, { escopo: 'proprio' })

  const ex = database.createRun({ workspaceId: ws, agenteId: agent.id, pedido: 'p', titulo: 't' })
  // falha sem conversa (rotina, tarefa): o erro pode trazer dado do setor
  database.updateRun(ex.id, { estado: 'failed', erro: 'FALHA-SECRETA' })
  database.createDelivery({
    workspaceId: ws,
    agenteId: agent.id,
    execucaoId: ex.id,
    titulo: 'ENTREGA-SECRETA',
    formato: 'pdf',
    caminho: 'x.pdf',
    tamanho: 1,
  })
  database.createTask({ workspaceId: ws, titulo: 'TAREFA-SECRETA', agenteId: agent.id, estado: 'review' })
  database.createPage({
    workspaceId: ws,
    slug: 'folha',
    titulo: 'PAGINA-SECRETA',
    corpo: 'x',
    autorTipo: 'agent',
    autorId: agent.id,
    setorId: department.id,
  })

  // a Bia não vê o agente nem o setor pelas rotas
  expect(
    (await bia('GET', `/api/w/${ws}/tasks`)).dados.some((t: Json) => t.titulo === 'TAREFA-SECRETA'),
  ).toBe(false)

  const fromAna = JSON.stringify((await ana('GET', `/api/w/${ws}/inbox`)).dados)
  const fromBia = JSON.stringify((await bia('GET', `/api/w/${ws}/inbox`)).dados)
  // a Ana vê tudo: o teste só vale se os itens existem
  expect(fromAna).toContain('ENTREGA-SECRETA')
  expect(fromAna).toContain('TAREFA-SECRETA')
  expect(fromAna).toContain('PAGINA-SECRETA')
  expect(fromAna).toContain('FALHA-SECRETA')
  expect(fromBia).not.toContain('FALHA-SECRETA')
  expect(fromBia).not.toContain('ENTREGA-SECRETA')
  expect(fromBia).not.toContain('TAREFA-SECRETA')
  expect(fromBia).not.toContain('PAGINA-SECRETA')

  // o mesmo corte vale ao marcar como vista e ao arquivar
  const seen = JSON.stringify((await bia('POST', `/api/w/${ws}/inbox/viewed`)).dados)
  expect(seen).not.toContain('SECRETA')
})

test('server health problem only lands in the inbox of whoever looks after settings', async () => {
  const ana = browser()
  const carla = browser()
  const ws: string = (await ana('POST', '/api/account/sign-in', { email: 'ana@acme.com', senha: '12345678' }))
    .dados.workspaces[0].id
  const cv = await ana('POST', `/api/w/${ws}/invites`, { email: 'carla@acme.com' })
  await carla('POST', '/api/account/signup', {
    nome: 'Carla',
    email: 'carla@acme.com',
    senha: '12345678',
    convite: cv.dados.link.split('/convite/')[1],
  })

  const server = (items: Json[]) => items.filter((i) => i.tipo === 'servidor').map((i) => i.chave)
  expect(server((await ana('GET', `/api/w/${ws}/inbox`)).dados.itens)).toContain('sv:https')
  expect(server((await carla('GET', `/api/w/${ws}/inbox`)).dados.itens)).toEqual([])
})
