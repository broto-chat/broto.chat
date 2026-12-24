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
const banco = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: banco, cifra: await createCipher('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const navegador = () => {
  let cookie = ''
  return async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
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
  const ana = navegador()
  const bia = navegador()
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

  const setor = banco.createDepartment(ws, { nome: 'Financeiro', cor: 'verde' })
  const agente = banco.createAgent(ws, {
    nome: 'Otto',
    funcao: 'Financeiro',
    cor: 'verde',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
    setorId: setor.id,
  })
  banco.changeMemberView(ws, biaId, { escopo: 'proprio' })

  const ex = banco.createRun({ workspaceId: ws, agenteId: agente.id, pedido: 'p', titulo: 't' })
  // falha sem conversa (rotina, tarefa): o erro pode trazer dado do setor
  banco.updateRun(ex.id, { estado: 'failed', erro: 'FALHA-SECRETA' })
  banco.createDelivery({
    workspaceId: ws,
    agenteId: agente.id,
    execucaoId: ex.id,
    titulo: 'ENTREGA-SECRETA',
    formato: 'pdf',
    caminho: 'x.pdf',
    tamanho: 1,
  })
  banco.createTask({ workspaceId: ws, titulo: 'TAREFA-SECRETA', agenteId: agente.id, estado: 'review' })
  banco.createPage({
    workspaceId: ws,
    slug: 'folha',
    titulo: 'PAGINA-SECRETA',
    corpo: 'x',
    autorTipo: 'agent',
    autorId: agente.id,
    setorId: setor.id,
  })

  // a Bia não vê o agente nem o setor pelas rotas
  expect(
    (await bia('GET', `/api/w/${ws}/tasks`)).dados.some((t: Json) => t.titulo === 'TAREFA-SECRETA'),
  ).toBe(false)

  const daAna = JSON.stringify((await ana('GET', `/api/w/${ws}/inbox`)).dados)
  const daBia = JSON.stringify((await bia('GET', `/api/w/${ws}/inbox`)).dados)
  // a Ana vê tudo: o teste só vale se os itens existem
  expect(daAna).toContain('ENTREGA-SECRETA')
  expect(daAna).toContain('TAREFA-SECRETA')
  expect(daAna).toContain('PAGINA-SECRETA')
  expect(daAna).toContain('FALHA-SECRETA')
  expect(daBia).not.toContain('FALHA-SECRETA')
  expect(daBia).not.toContain('ENTREGA-SECRETA')
  expect(daBia).not.toContain('TAREFA-SECRETA')
  expect(daBia).not.toContain('PAGINA-SECRETA')

  // o mesmo corte vale ao marcar como vista e ao arquivar
  const vista = JSON.stringify((await bia('POST', `/api/w/${ws}/inbox/viewed`)).dados)
  expect(vista).not.toContain('SECRETA')
})

test('server health problem only lands in the inbox of whoever looks after settings', async () => {
  const ana = navegador()
  const carla = navegador()
  const ws: string = (await ana('POST', '/api/account/sign-in', { email: 'ana@acme.com', senha: '12345678' }))
    .dados.workspaces[0].id
  const cv = await ana('POST', `/api/w/${ws}/invites`, { email: 'carla@acme.com' })
  await carla('POST', '/api/account/signup', {
    nome: 'Carla',
    email: 'carla@acme.com',
    senha: '12345678',
    convite: cv.dados.link.split('/convite/')[1],
  })

  const servidor = (itens: Json[]) => itens.filter((i) => i.tipo === 'servidor').map((i) => i.chave)
  expect(servidor((await ana('GET', `/api/w/${ws}/inbox`)).dados.itens)).toContain('sv:https')
  expect(servidor((await carla('GET', `/api/w/${ws}/inbox`)).dados.itens)).toEqual([])
})
