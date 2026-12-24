/** Uso por modelo, agente e conta (#288): preço versionado e nada de credencial ou e-mail. Sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { PRICE_VERSION, PRICES } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-uso-agregado-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
  LIMITE_TENTATIVAS: '1000',
})
const database = new Db()
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('s'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('aggregates by model, agent and account, with cost and table version, without email or key', async () => {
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
    let data = null
    try {
      data = JSON.parse(text)
    } catch {}
    return { status: r.status, dados: data, texto: text }
  }
  const ws = (
    await u('POST', '/api/account/signup', {
      nome: 'Uso',
      email: 'uso@agregado.test',
      senha: 'senha-bem-longa-1',
    })
  ).dados.workspaces[0].id
  const a = (
    await u('POST', `/api/w/${ws}/agents`, {
      nome: 'Rui',
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
    })
  ).dados.agente
  const account = database.createAiAccount({
    workspaceId: ws,
    provedor: 'anthropic',
    apelido: 'Pessoal',
    email: 'dono.secreto@exemplo.com',
    plano: 'pro',
    ultimos4: 'ZZ99',
    criadoPor: null,
  })
  const e1 = database.createRun({ workspaceId: ws, agenteId: a.id, pedido: 'um' })
  database.updateRun(e1.id, { tokens: { entrada: 1_000_000, saida: 100_000 }, contaId: account.id })
  const e2 = database.createRun({ workspaceId: ws, agenteId: a.id, pedido: 'dois' })
  database.updateRun(e2.id, { tokens: { entrada: 1_000_000, saida: 100_000 }, contaId: account.id })

  expect(database.getRun(e1.id)?.modelo).toBe('claude-sonnet-5-5')

  const r = await u('GET', `/api/w/${ws}/usage/aggregate?dias=7`)
  expect(r.status).toBe(200)
  expect(r.dados.versaoPrecos).toBe(PRICE_VERSION)
  expect(r.dados.linhas).toHaveLength(1)
  const l = r.dados.linhas[0]
  expect(l.modelo).toBe('claude-sonnet-5-5')
  expect(l.execucoes).toBe(2)
  expect(l.conta).toEqual({ id: account.id, apelido: 'Pessoal' })
  // 2 x (1M x 2 + 0,1M x 10) = 6 dólares
  expect(l.custo).toBeCloseTo(6, 6)
  expect(r.texto).not.toContain('dono.secreto')
  expect(r.texto).not.toContain('ZZ99')

  // sem login: não vê
  cookie = ''
  expect((await u('GET', `/api/w/${ws}/usage/aggregate`)).status).toBe(401)
})

test('account from another workspace does not show in the aggregate', async () => {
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
    let data = null
    try {
      data = JSON.parse(text)
    } catch {}
    return { status: r.status, dados: data, texto: text }
  }
  const mk = async (email: string) =>
    (await u('POST', '/api/account/signup', { nome: 'X', email, senha: 'senha-bem-longa-1' })).dados
      .workspaces[0].id as string
  const wsA = await mk('a@alheia.test')
  const wsB = await mk('b@alheia.test')
  const agent = (
    await u('POST', `/api/w/${wsB}/agents`, {
      nome: 'Bia',
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
    })
  ).dados.agente
  const foreign = database.createAiAccount({
    workspaceId: wsA,
    provedor: 'anthropic',
    apelido: 'DeOutro',
    email: 'alheio@exemplo.com',
    plano: 'pro',
    ultimos4: 'AB12',
    criadoPor: null,
  })
  const e = database.createRun({ workspaceId: wsB, agenteId: agent.id, pedido: 'x' })
  database.updateRun(e.id, { tokens: { entrada: 10, saida: 10 }, contaId: foreign.id })
  const r = await u('GET', `/api/w/${wsB}/usage/aggregate?dias=7`)
  expect(r.status).toBe(200)
  expect(r.texto).not.toContain('DeOutro')
  expect(r.texto).not.toContain('AB12')
  for (const l of r.dados.linhas) expect(l.conta).toBeNull()
})

test('PRECOS and PRICE_VERSION change together', () => {
  // Mudou a tabela? Atualize PRICE_VERSION e este par.
  const print = JSON.stringify(Object.entries(PRICES).sort(([x], [y]) => x.localeCompare(y)))
  expect([PRICE_VERSION, print]).toEqual([EXPECTED_PAIR.versao, EXPECTED_PAIR.impressao])
})

const EXPECTED_PAIR = {
  versao: '2026-12c',
  impressao:
    '[["claude-haiku-5-5",[0.1,0.5]],["claude-opus-5-5",[4,20]],["claude-sonnet-5-5",[2,10]],["gpt-5",[1.25,10]],["gpt-5-mini",[0.25,2]],["gpt-6-luna",[0.1,0.5]],["gpt-6.1-terra",[1,5]],["gpt-6.2-sol",[2,10]]]',
}
