/** Agente "somente local" (#267): nunca nuvem, nem como cérebro nem como reserva. Sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-somente-local-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
  LIMITE_TENTATIVAS: '1000',
})
const banco = new Db()
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  app = createApp({ config: cfg, db: banco, cifra: await createCipher('s'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('local only: default false, validates provider and fallback, duplicates and leaves a trail', async () => {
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
    let dados = null
    try {
      dados = JSON.parse(texto)
    } catch {}
    return { status: r.status, dados }
  }
  const ws = (
    await u('POST', '/api/account/signup', {
      nome: 'Loc',
      email: 'loc@local.test',
      senha: 'senha-bem-longa-1',
    })
  ).dados.workspaces[0].id
  const base = `/api/w/${ws}/agents`

  const comum = await u('POST', base, { nome: 'Comum', provedor: 'anthropic', modelo: 'x' })
  expect(comum.status).toBe(201)
  expect(comum.dados.agente.somenteLocal).toBe(false)

  const nuvem = await u('POST', base, {
    nome: 'Nuvem',
    provedor: 'anthropic',
    modelo: 'x',
    somenteLocal: true,
  })
  expect(nuvem.status).toBe(400)

  const local = await u('POST', base, {
    nome: 'Local',
    provedor: 'ollama',
    modelo: 'llama3',
    somenteLocal: true,
  })
  expect(local.status).toBe(201)
  expect(local.dados.agente.somenteLocal).toBe(true)

  const reservaNuvem = await u('PATCH', `${base}/${local.dados.agente.id}`, {
    reserva: { provedor: 'openai', modelo: 'gpt' },
  })
  expect(reservaNuvem.status).toBe(400)
  const paraNuvem = await u('PATCH', `${base}/${local.dados.agente.id}`, {
    provedor: 'anthropic',
    modelo: 'x',
  })
  expect(paraNuvem.status).toBe(400)
  expect(banco.agent(local.dados.agente.id)?.provedor).toBe('ollama')

  const ligar = await u('PATCH', `${base}/${comum.dados.agente.id}`, { somenteLocal: true })
  expect(ligar.status).toBe(400)
  const ok = await u('PATCH', `${base}/${comum.dados.agente.id}`, { provedor: 'ollama', somenteLocal: true })
  expect(ok.status).toBe(200)
  expect(banco.events(ws, 50, { tipo: 'agente.alterado' }).length).toBeGreaterThan(0)

  const copia = await u('POST', `${base}/${local.dados.agente.id}/duplicate`)
  expect(copia.dados.agente.somenteLocal).toBe(true)

  // lote: a mesma regra, sem atalho
  const lote = await u('POST', `${base}/batch`, {
    itens: [{ id: local.dados.agente.id, provedor: 'anthropic', modelo: 'x' }],
  })
  expect(lote.dados.feitos).toHaveLength(0)
  expect(lote.dados.recusados).toHaveLength(1)
  expect(banco.agent(local.dados.agente.id)?.provedor).toBe('ollama')
})

test('model fallback: default, limit of 3, repeated, local only and duplicate', async () => {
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
    let dados = null
    try {
      dados = JSON.parse(texto)
    } catch {}
    return { status: r.status, dados }
  }
  const ws = (
    await u('POST', '/api/account/signup', {
      nome: 'Res',
      email: 'res@local.test',
      senha: 'senha-bem-longa-1',
    })
  ).dados.workspaces[0].id
  const base = `/api/w/${ws}/agents`
  const m = (modelo: string, provedor = 'ollama') => ({ provedor, modelo })

  const a = await u('POST', base, { nome: 'Rv', provedor: 'ollama', modelo: 'llama3' })
  expect(a.dados.agente.modeloReserva).toEqual([])
  expect(a.dados.agente.politicaTroca).toBe('ask')
  const id = a.dados.agente.id

  const ok = await u('PATCH', `${base}/${id}`, {
    modeloReserva: [m('a'), m('b')],
    politicaTroca: 'automatico',
  })
  expect(ok.status).toBe(200)
  expect(ok.dados.modeloReserva).toHaveLength(2)
  expect(banco.agent(id)?.politicaTroca).toBe('automatic')

  expect(
    (await u('PATCH', `${base}/${id}`, { modeloReserva: [m('a'), m('b'), m('c'), m('d')] })).status,
  ).toBe(400)
  expect((await u('PATCH', `${base}/${id}`, { modeloReserva: [m('a'), m('a')] })).status).toBe(400)
  expect((await u('PATCH', `${base}/${id}`, { politicaTroca: 'sempre' })).status).toBe(400)

  await u('PATCH', `${base}/${id}`, { somenteLocal: true })
  expect((await u('PATCH', `${base}/${id}`, { modeloReserva: [m('x', 'openai')] })).status).toBe(400)

  const dup = await u('POST', `${base}/${id}/duplicate`, {})
  expect(dup.dados.agente.modeloReserva).toHaveLength(2)
  expect(dup.dados.agente.politicaTroca).toBe('automatic')

  // conta da reserva: precisa ser do workspace e do mesmo provedor
  const meuCookie = cookie
  const outro = (
    await u('POST', '/api/account/signup', {
      nome: 'Outro',
      email: 'outro@local.test',
      senha: 'senha-bem-longa-1',
    })
  ).dados.workspaces[0].id
  cookie = meuCookie
  const contaAlheia = banco.createAiAccount({
    workspaceId: outro,
    provedor: 'ollama',
    apelido: 'alheia',
    email: '',
    plano: '',
    ultimos4: '',
    criadoPor: 'x',
    // biome-ignore lint/suspicious/noExplicitAny: campos mínimos de teste
  } as any)
  const contaMinha = banco.createAiAccount({
    workspaceId: ws,
    provedor: 'ollama',
    apelido: 'minha',
    email: '',
    plano: '',
    ultimos4: '',
    criadoPor: 'x',
    // biome-ignore lint/suspicious/noExplicitAny: campos mínimos de teste
  } as any)
  const comConta = (contaId: string, provedor = 'ollama') => ({ provedor, modelo: 'z', contaId })
  expect((await u('PATCH', `${base}/${id}`, { modeloReserva: [comConta(contaAlheia.id)] })).status).toBe(400)
  expect((await u('PATCH', `${base}/${id}`, { modeloReserva: [comConta('nao-existe')] })).status).toBe(400)
  expect(
    (await u('PATCH', `${base}/${id}`, { modeloReserva: [comConta(contaMinha.id, 'openai')] })).status,
  ).toBe(400)
  expect(
    (
      await u('POST', base, {
        nome: 'Rv2',
        provedor: 'ollama',
        modelo: 'l',
        modeloReserva: [comConta(contaAlheia.id)],
      })
    ).status,
  ).toBe(400)
  expect((await u('PATCH', `${base}/${id}`, { modeloReserva: [comConta(contaMinha.id)] })).status).toBe(200)
})
