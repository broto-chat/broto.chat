/**
 * ADR 0061: "aprovar sempre" resolve também os pedidos iguais que já esperam (o agente pode pedir
 * vários de uma vez). Sem rede.
 */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-sempre-')
const database = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

const send = async (method: string, path: string, body?: unknown) => {
  const r = await app.app.request(`http://localhost${path}`, {
    method: method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  // biome-ignore lint/suspicious/noExplicitAny: resposta de teste, conferida com expect
  const data: any = await r.json().catch(() => null)
  return { status: r.status, dados: data }
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  app = createApp({ config: cfg, db: database, cifra: await createCipher('s'.repeat(32)) })
  const r = await send('POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@sempre.test',
    senha: 'senha-bem-longa-1',
  })
  ws = r.dados.workspaces[0].id
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const request = (agentId: string, tool: string, call: string, extra: object = {}) => {
  const e = database.createRun({ workspaceId: ws, agenteId: agentId, pedido: 'x' })
  return database.createApproval({
    workspaceId: ws,
    execucaoId: e.id,
    agenteId: agentId,
    conversaId: null,
    ferramenta: tool,
    argumentos: {},
    titulo: tool,
    resumo: '',
    risco: 'medium',
    motivo: 'Modo equilibrado do workspace (risco medio)',
    liberavel: true,
    chamadaId: call,
    ...extra,
  })
}

test('approve always resolves the equal pending requests; those of another tool or agent, not', async () => {
  const [seiva] = database.agents(ws)
  const agentEntry = seiva?.id ?? ''
  const other = database.createAgent(ws, {
    nome: 'Rui',
    funcao: 'Dev',
    cor: 'bleu',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: {},
  })
  const a1 = request(agentEntry, 'rodar_comando', 'c1')
  const a2 = request(agentEntry, 'rodar_comando', 'c2')
  const a3 = request(agentEntry, 'rodar_comando', 'c3', { irreversivel: true })
  const b1 = request(agentEntry, 'escrever_arquivo', 'c4')
  const c1 = request(other.id, 'rodar_comando', 'c5')
  const r = await send('POST', `/api/w/${ws}/approvals/${a1.id}`, { decisao: 'approved', sempre: true })
  expect(r.status).toBe(200)
  expect(database.approval(a2.id)?.estado).toBe('approved')
  expect(database.approval(a3.id)?.estado).toBe('pending')
  expect(database.approval(b1.id)?.estado).toBe('pending')
  expect(database.approval(c1.id)?.estado).toBe('pending')
  expect(database.agent(agentEntry)?.sempreAprovado).toContain('rodar_comando')
})

test('an action that cannot be undone never becomes "always" or releases the work', async () => {
  const [seiva] = database.agents(ws)
  const agentEntry = seiva?.id ?? ''
  const sent = request(agentEntry, 'enviar_email', 'c6', { irreversivel: true })
  const r = await send('POST', `/api/w/${ws}/approvals/${sent.id}`, {
    decisao: 'approved',
    metodo: 'two_step',
    sempre: true,
    trabalho: true,
  })
  expect(r.status).toBe(200)
  expect(database.agent(agentEntry)?.sempreAprovado).not.toContain('enviar_email')
  expect(app.motor.trabalhoLiberado.has(sent.execucaoId)).toBe(false)
})
