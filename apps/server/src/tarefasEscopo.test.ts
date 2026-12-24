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

test('archive done only takes tasks in the scope of the requester (#700)', async () => {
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
  const otto = banco.createAgent(ws, {
    nome: 'Otto',
    funcao: 'Financeiro',
    cor: 'verde',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
    setorId: setor.id,
  })
  banco.changeMemberView(ws, biaId, { escopo: 'proprio' })

  const alheia = banco.createTask({
    workspaceId: ws,
    titulo: 'fechar o caixa',
    agenteId: otto.id,
    estado: 'done',
  })
  const solta = banco.createTask({ workspaceId: ws, titulo: 'sem agente', estado: 'done' })

  // Bia não vê o Otto: a tarefa dele nem aparece para ela
  const lista = await bia('GET', `/api/w/${ws}/tasks`)
  expect(lista.dados.map((t: Json) => t.id)).not.toContain(alheia.id)

  expect((await bia('POST', `/api/w/${ws}/tasks/archive-done`)).status).toBe(200)
  expect(banco.task(alheia.id)?.arquivada).toBe(false)
  expect(banco.task(solta.id)?.arquivada).toBe(true)

  // quem vê tudo arquiva o resto
  expect((await ana('POST', `/api/w/${ws}/tasks/archive-done`)).status).toBe(200)
  expect(banco.task(alheia.id)?.arquivada).toBe(true)
})
