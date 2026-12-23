/** Uso por modelo, agente e conta (#288): preço versionado e nada de credencial ou e-mail. Sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { VERSAO_PRECOS } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

setDefaultTimeout(30_000)

const dir = pastaTemporaria('broto-uso-plano-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
  LIMITE_TENTATIVAS: '1000',
})
const banco = new Banco()
let app: ReturnType<typeof criaApp>

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('s'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})
test('GET /usage/plan: no plan, then connected, with usage only from the plan account and no sensitive data', async () => {
  let cookie = ''
  // biome-ignore lint/suspicious/noExplicitAny: respostas de teste
  const u = async (metodo: string, caminho: string, corpo?: unknown): Promise<any> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const texto = await r.text()
    return { status: r.status, dados: JSON.parse(texto), texto }
  }
  const ws = (
    await u('POST', '/api/conta/cadastro', {
      nome: 'Plano',
      email: 'plano@uso.test',
      senha: 'senha-bem-longa-1',
    })
  ).dados.workspaces[0].id
  const vazio = await u('GET', `/api/w/${ws}/usage/plan`)
  expect(vazio.status).toBe(200)
  expect(vazio.dados.conexao).toEqual({ estado: 'sem_plano' })
  expect(vazio.dados.hoje.execucoes).toBe(0)
  expect(vazio.dados.hoje.equivalente).toBeNull()

  const a = (
    await u('POST', `/api/w/${ws}/agentes`, {
      nome: 'Rui',
      provedor: 'claude-code',
      modelo: 'claude-sonnet-5-5',
    })
  ).dados.agente
  const plano = banco.criaContaIa({
    workspaceId: ws,
    provedor: 'claude-code',
    apelido: 'Meu Claude',
    email: 'segredo@exemplo.com',
    plano: 'max',
    ultimos4: '',
    criadoPor: null,
  })
  const chave = banco.criaContaIa({
    workspaceId: ws,
    provedor: 'anthropic',
    apelido: 'Chave',
    email: '',
    plano: '',
    ultimos4: 'ZZ99',
    criadoPor: null,
  })
  const e1 = banco.criaExecucao({ workspaceId: ws, agenteId: a.id, pedido: 'um' })
  banco.atualizaExecucao(e1.id, { tokens: { entrada: 1000, saida: 200 }, contaId: plano.id })
  const e2 = banco.criaExecucao({ workspaceId: ws, agenteId: a.id, pedido: 'dois' })
  banco.atualizaExecucao(e2.id, { tokens: { entrada: 5000, saida: 500 }, contaId: chave.id })

  const r = await u('GET', `/api/w/${ws}/usage/plan`)
  expect(r.dados.conexao.estado).toBe('conectado')
  expect(r.dados.conexao.conta).toEqual({ id: plano.id, apelido: 'Meu Claude', plano: 'max' })
  expect(r.dados.hoje.execucoes).toBe(1)
  expect(r.dados.hoje.entrada).toBe(1000)
  expect(r.dados.seteDias.execucoes).toBe(1)
  expect(r.dados.mes.execucoes).toBe(1)
  expect(r.texto).not.toContain('segredo@exemplo.com')

  banco.atualizaContaIa(plano.id, { estado: 'invalid' })
  expect((await u('GET', `/api/w/${ws}/usage/plan`)).dados.conexao.estado).toBe('precisa_entrar')
})
