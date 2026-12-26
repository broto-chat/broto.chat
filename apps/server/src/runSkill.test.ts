import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-hab-exec-')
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

test('save run as a skill: enters as a proposal, without arguments or secret (#996)', async () => {
  let cookie = ''
  const request = async (method: string, path: string, body?: unknown) => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, dados: (await r.json().catch(() => null)) as Json }
  }
  const ws: string = (
    await request('POST', '/api/account/signup', { nome: 'Ana', email: 'ana@acme.com', senha: '12345678' })
  ).dados.workspaces[0].id
  const agent = database.createAgent(ws, {
    nome: 'Max',
    funcao: 'Apoio',
    cor: 'verde',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
  })
  const ex = database.createRun({ workspaceId: ws, agenteId: agent.id, pedido: 'resumir', titulo: 'Resumo' })
  const route = `/api/w/${ws}/runs/${ex.id}/skill`

  // execução que não terminou bem não vira habilidade
  database.updateRun(ex.id, { estado: 'failed', erro: 'x' })
  expect((await request('POST', route, { nome: 'resumo' })).status).toBe(400)

  database.updateRun(ex.id, {
    estado: 'ready',
    historico: [
      { papel: 'usuario', texto: 'resumir' },
      {
        papel: 'assistente',
        texto: '',
        chamadas: [
          { id: 'c1', nome: 'read_note', argumentos: { slug: 'senha-sk-ant-api03-SEGREDO123456789' } },
        ],
      },
      { papel: 'ferramenta', resultados: [{ chamadaId: 'c1', nome: 'read_note', conteudo: 'ok' }] },
    ],
  })
  const r = await request('POST', route, { nome: 'resumo' })
  expect(r.status).toBe(201)
  expect(r.dados.habilidade.estado).toBe('proposed')
  expect(r.dados.habilidade.instrucao).toContain('read_note')
  expect(JSON.stringify(r.dados)).not.toContain('SEGREDO123456789')
  // proposta não vale para agente nenhum até ativar
  expect(database.skillByName(ws, 'resumo')).toBeNull()
  expect((await request('POST', route, { nome: 'resumo' })).status).toBe(409)
  const activate = `/api/w/${ws}/skills/${r.dados.habilidade.id}/activate`
  expect((await request('POST', activate, {})).status).toBe(400)
  const { lida } = (await request('GET', activate.replace('/activate', '/review'))).dados
  expect((await request('POST', activate, { confirmo: true, lida })).status).toBe(200)
})
