/** Uso por modelo, agente e conta (#288): preço versionado e nada de credencial ou e-mail. Sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { PRICE_VERSION } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { LoginsClaude } from './loginClaude'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-uso-plano-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
  LIMITE_TENTATIVAS: '1000',
})
const database = new Db()
let serverLogin = false
const loginsClaude = new LoginsClaude({
  dataDir: dir,
  bin: 'claude',
  novoId: () => 'x',
  executa: () => ({
    escreve: () => {},
    mata: () => {},
    saida: () =>
      JSON.stringify(
        serverLogin
          ? { loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'max', email: 'dono@exemplo.com' }
          : { loggedIn: false },
      ),
    fim: Promise.resolve(0),
  }),
})
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('s'.repeat(32)), loginsClaude })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})
test('GET /usage/plan: no plan, then connected, with usage only from the plan account and no sensitive data', async () => {
  let cookie = ''
  // biome-ignore lint/suspicious/noExplicitAny: respostas de teste
  const u = async (method: string, path: string, body?: unknown): Promise<any> => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const text = await r.text()
    return { status: r.status, dados: JSON.parse(text), texto: text }
  }
  const ws = (
    await u('POST', '/api/conta/cadastro', {
      nome: 'Plano',
      email: 'plano@uso.test',
      senha: 'senha-bem-longa-1',
    })
  ).dados.workspaces[0].id
  const empty = await u('GET', `/api/w/${ws}/usage/plan`)
  expect(empty.status).toBe(200)
  expect(empty.dados.conexao).toEqual({ estado: 'sem_plano' })
  expect(empty.dados.hoje.execucoes).toBe(0)
  expect(empty.dados.hoje.equivalente).toBeNull()

  const a = (
    await u('POST', `/api/w/${ws}/agentes`, {
      nome: 'Rui',
      provedor: 'claude-code',
      modelo: 'claude-sonnet-5-5',
    })
  ).dados.agente
  const plan = database.createAiAccount({
    workspaceId: ws,
    provedor: 'claude-code',
    apelido: 'Meu Claude',
    email: 'segredo@exemplo.com',
    plano: 'max',
    ultimos4: '',
    criadoPor: null,
  })
  const key = database.createAiAccount({
    workspaceId: ws,
    provedor: 'anthropic',
    apelido: 'Chave',
    email: '',
    plano: '',
    ultimos4: 'ZZ99',
    criadoPor: null,
  })
  const e1 = database.createRun({ workspaceId: ws, agenteId: a.id, pedido: 'um' })
  database.updateRun(e1.id, { tokens: { entrada: 1000, saida: 200 }, contaId: plan.id })
  const e2 = database.createRun({ workspaceId: ws, agenteId: a.id, pedido: 'dois' })
  database.updateRun(e2.id, { tokens: { entrada: 5000, saida: 500 }, contaId: key.id })

  const r = await u('GET', `/api/w/${ws}/usage/plan`)
  expect(r.dados.conexao.estado).toBe('conectado')
  expect(r.dados.conexao.conta).toEqual({ id: plan.id, apelido: 'Meu Claude', plano: 'max' })
  expect(r.dados.hoje.execucoes).toBe(1)
  expect(r.dados.hoje.entrada).toBe(1000)
  expect(r.dados.seteDias.execucoes).toBe(1)
  expect(r.dados.mes.execucoes).toBe(1)
  expect(r.texto).not.toContain('segredo@exemplo.com')

  database.updateAiAccount(plan.id, { estado: 'limit', limiteAte: Date.now() + 3_600_000 })
  expect((await u('GET', `/api/w/${ws}/usage/plan`)).dados.conexao.estado).toBe('limite')

  serverLogin = true
  const e3 = database.createRun({ workspaceId: ws, agenteId: a.id, pedido: 'três' })
  database.updateRun(e3.id, { tokens: { entrada: 300, saida: 40 } })
  database.updateAiAccount(plan.id, { estado: 'disabled' })
  const realNow = Date.now
  Date.now = () => realNow() + 61_000
  const server = await u('GET', `/api/w/${ws}/usage/plan`)
  Date.now = realNow
  expect(server.dados.conexao).toEqual({
    estado: 'conectado',
    conta: { id: null, apelido: '', plano: 'max' },
    limiteAte: null,
  })
  expect(server.dados.hoje.entrada).toBe(1300)
  expect(server.texto).not.toContain('dono@exemplo.com')

  database.updateAiAccount(plan.id, { estado: 'invalid' })
  expect((await u('GET', `/api/w/${ws}/usage/plan`)).dados.conexao.estado).toBe('precisa_entrar')
})

test('GET /usage/plan: a team that is not of the server owner does not see the login of the server', async () => {
  serverLogin = true
  const signup = await app.app.request('/api/conta/cadastro', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Outra', email: 'outra@uso.test', senha: 'senha-bem-longa-1' }),
  })
  const cookie = signup.headers.get('set-cookie')?.split(';')[0] ?? ''
  const ws = ((await signup.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id
  const r = await app.app.request(`/api/w/${ws}/usage/plan`, { headers: { cookie } })
  expect(r.status).toBe(200)
  expect(((await r.json()) as { conexao: unknown }).conexao).toEqual({ estado: 'sem_plano' })
})
