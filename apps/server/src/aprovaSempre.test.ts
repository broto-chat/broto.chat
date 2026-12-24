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
const banco = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

const pede = async (metodo: string, caminho: string, corpo?: unknown) => {
  const r = await app.app.request(`http://localhost${caminho}`, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  // biome-ignore lint/suspicious/noExplicitAny: resposta de teste, conferida com expect
  const dados: any = await r.json().catch(() => null)
  return { status: r.status, dados }
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  app = createApp({ config: cfg, db: banco, cifra: await createCipher('s'.repeat(32)) })
  const r = await pede('POST', '/api/account/signup', {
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

const pedido = (agenteId: string, ferramenta: string, chamada: string, extra: object = {}) => {
  const e = banco.createRun({ workspaceId: ws, agenteId, pedido: 'x' })
  return banco.createApproval({
    workspaceId: ws,
    execucaoId: e.id,
    agenteId,
    conversaId: null,
    ferramenta,
    argumentos: {},
    titulo: ferramenta,
    resumo: '',
    risco: 'medium',
    motivo: 'Modo equilibrado do workspace (risco medio)',
    liberavel: true,
    chamadaId: chamada,
    ...extra,
  })
}

test('approve always resolves the equal pending requests; those of another tool or agent, not', async () => {
  const [seiva] = banco.agents(ws)
  const ag = seiva?.id ?? ''
  const outro = banco.createAgent(ws, {
    nome: 'Rui',
    funcao: 'Dev',
    cor: 'bleu',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: {},
  })
  const a1 = pedido(ag, 'rodar_comando', 'c1')
  const a2 = pedido(ag, 'rodar_comando', 'c2')
  const a3 = pedido(ag, 'rodar_comando', 'c3', { irreversivel: true })
  const b1 = pedido(ag, 'escrever_arquivo', 'c4')
  const c1 = pedido(outro.id, 'rodar_comando', 'c5')
  const r = await pede('POST', `/api/w/${ws}/approvals/${a1.id}`, { decisao: 'approved', sempre: true })
  expect(r.status).toBe(200)
  expect(banco.approval(a2.id)?.estado).toBe('approved')
  expect(banco.approval(a3.id)?.estado).toBe('pending')
  expect(banco.approval(b1.id)?.estado).toBe('pending')
  expect(banco.approval(c1.id)?.estado).toBe('pending')
  expect(banco.agent(ag)?.sempreAprovado).toContain('rodar_comando')
})
