import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = pastaTemporaria('broto-canais-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''
const banco = new Banco()

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('x'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste
type Json = any
const pede = async (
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
  return { status: r.status, dados: await r.json().catch(() => null) }
}

describe('channels: archive and reply mode (#196)', () => {
  test('archiving blocks messages and unarchiving restores them', async () => {
    const r = await pede('POST', '/api/account/signup', {
      nome: 'Ana',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const w = await pede('GET', `/api/w/${ws}`)
    const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
    expect(geral.arquivada).toBe(false)
    const a = await pede('PATCH', `/api/w/${ws}/conversations/${geral.id}`, { arquivada: true })
    expect(a.status).toBe(200)
    expect(a.dados.arquivada).toBe(true)
    const m = await pede('POST', `/api/w/${ws}/conversations/${geral.id}/messages`, { texto: 'oi' })
    expect(m.status).toBe(409)
    await pede('PATCH', `/api/w/${ws}/conversations/${geral.id}`, { arquivada: false })
    const ok = await pede('POST', `/api/w/${ws}/conversations/${geral.id}/messages`, { texto: 'oi' })
    expect(ok.status).toBe(201)
    const rastro = (await pede('GET', `/api/w/${ws}/audit`)).dados
    const tipos = JSON.stringify(rastro)
    expect(tipos).toContain('conversa.arquivada')
    expect(tipos).toContain('conversa.desarquivada')
  })

  test('direct does not archive; outside agent is refused', async () => {
    const w = await pede('GET', `/api/w/${ws}`)
    const dm = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direta')
    expect((await pede('PATCH', `/api/w/${ws}/conversations/${dm.id}`, { arquivada: true })).status).toBe(400)
    const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
    const r = await pede('PATCH', `/api/w/${ws}/conversations/${geral.id}`, {
      respostas: { 'x-fora': 'sempre' },
    })
    expect(r.status).toBe(400)
  })

  test('mode "sempre" replies without @ and "nunca" ignores the @', async () => {
    const w = await pede('GET', `/api/w/${ws}`)
    const seiva = w.dados.agentes[0]
    const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
    const execucoes = async () =>
      (await app.motor.ocioso(), await pede('GET', `/api/w/${ws}/runs`)).dados.length
    const antes = await execucoes()
    await pede('POST', `/api/w/${ws}/conversations/${geral.id}/messages`, { texto: 'without calling anyone' })
    expect(await execucoes()).toBe(antes)
    const s = await pede('PATCH', `/api/w/${ws}/conversations/${geral.id}`, {
      respostas: { [seiva.id]: 'sempre' },
    })
    expect(s.dados.respostas[seiva.id]).toBe('sempre')
    await pede('POST', `/api/w/${ws}/conversations/${geral.id}/messages`, { texto: 'agora sem @' })
    expect(await execucoes()).toBe(antes + 1)
    await app.motor.ocioso()
    await pede('PATCH', `/api/w/${ws}/conversations/${geral.id}`, { respostas: { [seiva.id]: 'nunca' } })
    const meio = await execucoes()
    await pede('POST', `/api/w/${ws}/conversations/${geral.id}/messages`, { texto: '@Seiva oi' })
    expect(await execucoes()).toBe(meio)
  })

  test('message that calls someone wakes only the one called, even with others on "sempre"', async () => {
    const w = await pede('GET', `/api/w/${ws}`)
    const seiva = w.dados.agentes[0]
    const geral = w.dados.conversas.find((c: { nome: string }) => c.nome === 'geral')
    const lia = banco.criaAgente(ws, {
      nome: 'Lia',
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'padrão',
      acessos: {},
      responsavelId: null,
    })
    const tico = banco.criaAgente(ws, {
      nome: 'Tico',
      funcao: 'QA',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'padrão',
      acessos: {},
      responsavelId: null,
    })
    for (const a of [lia, tico]) banco.adicionaParticipante(geral.id, { tipo: 'agente', id: a.id })
    await pede('PATCH', `/api/w/${ws}/conversations/${geral.id}`, {
      respostas: { [seiva.id]: 'sempre', [lia.id]: 'sempre', [tico.id]: 'sempre' },
    })
    await app.motor.ocioso()
    const quem = async () => {
      await app.motor.ocioso()
      return (await pede('GET', `/api/w/${ws}/runs`)).dados.map((e: { agenteId: string }) => e.agenteId)
    }
    const antes = (await quem()).length
    await pede('POST', `/api/w/${ws}/conversations/${geral.id}/messages`, { texto: '@Lia pode olhar isso?' })
    const depois = await quem()
    expect(depois.length).toBe(antes + 1)
    expect(depois).toContain(lia.id)
    // without calling anyone, os três em 'sempre' respondem
    await pede('POST', `/api/w/${ws}/conversations/${geral.id}/messages`, { texto: 'bom dia, time' })
    expect((await quem()).length).toBe(antes + 4)
  })
})

describe('channels: repeated name (#703)', () => {
  test('refuses with 409 the same name, with capital letter or with #', async () => {
    const r = await pede('POST', '/api/account/signup', {
      nome: 'Bia',
      email: 'bia-canais@ex.com',
      senha: '12345678',
    })
    const w = r.dados.workspaces[0].id
    for (const nome of ['geral', 'Geral', '#geral', '# GERAL ']) {
      const x = await pede('POST', `/api/w/${w}/conversations`, { nome })
      expect(x.status).toBe(409)
      expect(x.dados.erro).toBe('Já existe um #geral.')
    }
    const vendas = await pede('POST', `/api/w/${w}/conversations`, { nome: 'Time de Vendas' })
    expect(vendas.status).toBe(201)
    expect(vendas.dados.nome).toBe('time-de-vendas')
    const deNovo = await pede('POST', `/api/w/${w}/conversations`, { nome: '#time de vendas' })
    expect(deNovo.status).toBe(409)
    expect(deNovo.dados.erro).toBe('Já existe um #time-de-vendas.')
    expect((await pede('POST', `/api/w/${w}/conversations`, { nome: '#' })).status).toBe(400)
  })

  test('renaming to another channel name is also refused', async () => {
    const r = await pede('POST', '/api/account/signup', {
      nome: 'Caio',
      email: 'caio-canais@ex.com',
      senha: '12345678',
    })
    const w = r.dados.workspaces[0].id
    const suporte = (await pede('POST', `/api/w/${w}/conversations`, { nome: 'suporte' })).dados
    const x = await pede('PATCH', `/api/w/${w}/conversations/${suporte.id}`, { nome: 'Geral' })
    expect(x.status).toBe(409)
    expect((await pede('PATCH', `/api/w/${w}/conversations/${suporte.id}`, { nome: 'suporte' })).status).toBe(
      200,
    )
  })
})

describe('channels: who replies without @', () => {
  test('by the name at the start, in the agent thread and, with a single agent in the channel, it', async () => {
    const r = await pede('POST', '/api/account/signup', {
      nome: 'Rafa',
      email: 'rafa-semarroba@ex.com',
      senha: '12345678',
    })
    const w = r.dados.workspaces[0].id
    const seiva = (await pede('GET', `/api/w/${w}`)).dados.agentes[0]
    const c = (await pede('POST', `/api/w/${w}/conversations`, { nome: 'tarefas' })).dados
    const db = banco
    db.adicionaParticipante(c.id, { tipo: 'agente', id: seiva.id })
    const execucoes = async () => {
      await app.motor.ocioso()
      return (await pede('GET', `/api/w/${w}/runs`)).dados.length
    }
    const antes = await execucoes()
    await pede('POST', `/api/w/${w}/conversations/${c.id}/messages`, { texto: 'does anyone see this?' })
    expect(await execucoes()).toBe(antes + 1)
    await pede('POST', `/api/w/${w}/conversations/${c.id}/messages`, { texto: `${seiva.nome}, e agora?` })
    expect(await execucoes()).toBe(antes + 2)
    const raiz = db.criaMensagem({
      conversaId: c.id,
      autorTipo: 'agente',
      autorId: seiva.id,
      texto: 'Abri o PR.',
    })
    await pede('POST', `/api/w/${w}/conversations/${c.id}/messages`, {
      texto: 'ficou bom',
      threadId: raiz.id,
    })
    expect(await execucoes()).toBe(antes + 3)
  })
})
