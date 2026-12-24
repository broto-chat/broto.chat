import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { DEFAULT_PREFERENCES } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import type { Email } from './email'

const dir = temporaryFolder('broto-email-escopo-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
let app: ReturnType<typeof createApp>
const database = new Db()
const sent: Email[] = []

beforeAll(async () => {
  app = createApp({
    config: cfg,
    db: database,
    cifra: await createCipher('z'.repeat(32)),
    enviador: async (e) => {
      sent.push(e)
    },
  })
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

const wantsEverything = {
  ...DEFAULT_PREFERENCES,
  notificacoes: {
    ...DEFAULT_PREFERENCES.notificacoes,
    email: true,
    tipos: { aprovacoes: true, mencoes: true, falhas: true, entregas: true },
  },
}
const target = () => sent.map((e) => e.para).sort()

test('failure and delivery email only for whoever sees the agent and the conversation (#698)', async () => {
  const ana = browser()
  const bia = browser()
  const cad = await ana('POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@acme.com',
    senha: '12345678',
  })
  const ws: string = cad.dados.workspaces[0].id
  const anaId: string = cad.dados.pessoa.id
  const cv = await ana('POST', `/api/w/${ws}/invites`, { email: 'bia@acme.com' })
  const biaId: string = (
    await bia('POST', '/api/account/signup', {
      nome: 'Bia',
      email: 'bia@acme.com',
      senha: '12345678',
      convite: cv.dados.link.split('/convite/')[1],
    })
  ).dados.pessoa.id
  database.setPreferences(ws, anaId, wantsEverything)
  database.setPreferences(ws, biaId, wantsEverything)
  const w = database.workspace(ws)
  if (!w) throw new Error('sem workspace')

  const agent = (name: string, departmentId: string | null) =>
    database.createAgent(ws, {
      nome: name,
      funcao: name,
      cor: 'verde',
      instrucoes: '',
      provedor: 'ollama',
      modelo: 'x',
      setorId: departmentId,
      responsavelId: anaId,
    })
  const max = agent('Max', null)
  const otto = agent('Otto', database.createDepartment(ws, { nome: 'Financeiro', cor: 'verde' }).id)

  // 1. falha numa DM da Ana com o Max: a Bia não participa nem decide os pedidos do Max
  const dm = database.createConversation(ws, 'direct', 'Max', [
    { tipo: 'person', id: anaId },
    { tipo: 'agent', id: max.id },
  ])
  const ex = database.createRun({
    workspaceId: ws,
    agenteId: max.id,
    conversaId: dm.id,
    pedido: 'p',
    titulo: 't',
  })
  const failure = database.updateRun(ex.id, { estado: 'failed', erro: 'ERRO-DA-DM' })
  if (!failure) throw new Error('no run')
  sent.length = 0
  app.avisa(ws, { tipo: 'execucao', execucao: failure })
  expect(target()).toEqual(['ana@acme.com'])

  // a mesma falha sem conversa (rotina) vai para as duas
  const ex2 = database.createRun({ workspaceId: ws, agenteId: max.id, pedido: 'p', titulo: 't' })
  const failure2 = database.updateRun(ex2.id, { estado: 'failed', erro: 'x' })
  if (!failure2) throw new Error('no run')
  sent.length = 0
  app.avisa(ws, { tipo: 'execucao', execucao: failure2 })
  expect(target()).toEqual(['ana@acme.com', 'bia@acme.com'])

  // 2. a Bia passa a ver só o que é dela: Otto (setor Financeiro) fica de fora
  database.changeMemberView(ws, biaId, { escopo: 'proprio' })
  const ex3 = database.createRun({ workspaceId: ws, agenteId: otto.id, pedido: 'p', titulo: 't' })
  const failure3 = database.updateRun(ex3.id, { estado: 'failed', erro: 'ERRO-DO-SETOR' })
  if (!failure3) throw new Error('no run')
  sent.length = 0
  app.avisa(ws, { tipo: 'execucao', execucao: failure3 })
  expect(target()).toEqual(['ana@acme.com'])

  // entrega sem conversa do Otto: só quem vê o agente
  const delivery = database.createDelivery({
    workspaceId: ws,
    agenteId: otto.id,
    execucaoId: ex3.id,
    titulo: 'ENTREGA-DO-SETOR',
    formato: 'pdf',
    caminho: 'x.pdf',
    tamanho: 1,
  })
  sent.length = 0
  app.avisa(ws, { tipo: 'entrega', entrega: delivery })
  expect(target()).toEqual(['ana@acme.com'])
  expect(sent.some((e) => e.para === 'bia@acme.com')).toBe(false)
})
