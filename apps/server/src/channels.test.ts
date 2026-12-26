import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-canais-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('x'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste
type Json = any
const request = async (
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; dados: Json }> => {
  const r = await app.app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { status: r.status, dados: await r.json().catch(() => null) }
}

describe('channels: archive and reply mode (#196)', () => {
  test('archiving blocks messages and unarchiving restores them', async () => {
    const r = await request('POST', '/api/account/signup', {
      nome: 'Ana',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const w = await request('GET', `/api/w/${ws}`)
    const general = w.dados.conversas.find((c: { nome: string }) => c.nome === 'general')
    expect(general.arquivada).toBe(false)
    const a = await request('PATCH', `/api/w/${ws}/conversations/${general.id}`, { arquivada: true })
    expect(a.status).toBe(200)
    expect(a.dados.arquivada).toBe(true)
    const m = await request('POST', `/api/w/${ws}/conversations/${general.id}/messages`, { texto: 'oi' })
    expect(m.status).toBe(409)
    await request('PATCH', `/api/w/${ws}/conversations/${general.id}`, { arquivada: false })
    const ok = await request('POST', `/api/w/${ws}/conversations/${general.id}/messages`, { texto: 'oi' })
    expect(ok.status).toBe(201)
    const trace = (await request('GET', `/api/w/${ws}/audit`)).dados
    const types = JSON.stringify(trace)
    expect(types).toContain('conversa.arquivada')
    expect(types).toContain('conversa.desarquivada')
  })

  test('direct does not archive; outside agent is refused', async () => {
    const w = await request('GET', `/api/w/${ws}`)
    const dm = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direct')
    expect((await request('PATCH', `/api/w/${ws}/conversations/${dm.id}`, { arquivada: true })).status).toBe(
      400,
    )
    const general = w.dados.conversas.find((c: { nome: string }) => c.nome === 'general')
    const r = await request('PATCH', `/api/w/${ws}/conversations/${general.id}`, {
      respostas: { 'x-fora': 'sempre' },
    })
    expect(r.status).toBe(400)
  })

  test('mode "sempre" replies without @ and "nunca" ignores the @', async () => {
    const w = await request('GET', `/api/w/${ws}`)
    const seiva = w.dados.agentes[0]
    const general = w.dados.conversas.find((c: { nome: string }) => c.nome === 'general')
    const runs = async () => (await app.motor.idle(), await request('GET', `/api/w/${ws}/runs`)).dados.length
    const before = await runs()
    await request('POST', `/api/w/${ws}/conversations/${general.id}/messages`, {
      texto: 'without calling anyone',
    })
    expect(await runs()).toBe(before)
    const s = await request('PATCH', `/api/w/${ws}/conversations/${general.id}`, {
      respostas: { [seiva.id]: 'sempre' },
    })
    expect(s.dados.respostas[seiva.id]).toBe('sempre')
    await request('POST', `/api/w/${ws}/conversations/${general.id}/messages`, { texto: 'agora sem @' })
    expect(await runs()).toBe(before + 1)
    await app.motor.idle()
    await request('PATCH', `/api/w/${ws}/conversations/${general.id}`, { respostas: { [seiva.id]: 'nunca' } })
    const middle = await runs()
    await request('POST', `/api/w/${ws}/conversations/${general.id}/messages`, { texto: '@Seiva oi' })
    expect(await runs()).toBe(middle)
  })

  test('message that calls someone wakes only the one called, even with others on "sempre"', async () => {
    const w = await request('GET', `/api/w/${ws}`)
    const seiva = w.dados.agentes[0]
    const general = w.dados.conversas.find((c: { nome: string }) => c.nome === 'general')
    const lia = database.createAgent(ws, {
      nome: 'Lia',
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'default',
      acessos: {},
      responsavelId: null,
    })
    const tico = database.createAgent(ws, {
      nome: 'Tico',
      funcao: 'QA',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'default',
      acessos: {},
      responsavelId: null,
    })
    for (const a of [lia, tico]) database.addParticipant(general.id, { tipo: 'agent', id: a.id })
    await request('PATCH', `/api/w/${ws}/conversations/${general.id}`, {
      respostas: { [seiva.id]: 'sempre', [lia.id]: 'sempre', [tico.id]: 'sempre' },
    })
    await app.motor.idle()
    const who = async () => {
      await app.motor.idle()
      return (await request('GET', `/api/w/${ws}/runs`)).dados.map((e: { agenteId: string }) => e.agenteId)
    }
    const before = (await who()).length
    await request('POST', `/api/w/${ws}/conversations/${general.id}/messages`, {
      texto: '@Lia pode olhar isso?',
    })
    const after = await who()
    expect(after.length).toBe(before + 1)
    expect(after).toContain(lia.id)
    // without calling anyone, os três em 'sempre' respondem
    await request('POST', `/api/w/${ws}/conversations/${general.id}/messages`, { texto: 'bom dia, time' })
    expect((await who()).length).toBe(before + 4)
  })
})

describe('channels: repeated name (#703)', () => {
  test('refuses with 409 the same name, with capital letter or with #', async () => {
    const r = await request('POST', '/api/account/signup', {
      nome: 'Bia',
      email: 'bia-canais@ex.com',
      senha: '12345678',
    })
    const w = r.dados.workspaces[0].id
    for (const name of ['geral', 'Geral', '#geral', '# GERAL ']) {
      const x = await request('POST', `/api/w/${w}/conversations`, { nome: name })
      expect(x.status).toBe(409)
      expect(x.dados.erro).toBe('Já existe um #geral.')
    }
    const sales = await request('POST', `/api/w/${w}/conversations`, { nome: 'Time de Vendas' })
    expect(sales.status).toBe(201)
    expect(sales.dados.nome).toBe('time-de-vendas')
    const again = await request('POST', `/api/w/${w}/conversations`, { nome: '#time de vendas' })
    expect(again.status).toBe(409)
    expect(again.dados.erro).toBe('Já existe um #time-de-vendas.')
    expect((await request('POST', `/api/w/${w}/conversations`, { nome: '#' })).status).toBe(400)
  })

  test('renaming to another channel name is also refused', async () => {
    const r = await request('POST', '/api/account/signup', {
      nome: 'Caio',
      email: 'caio-canais@ex.com',
      senha: '12345678',
    })
    const w = r.dados.workspaces[0].id
    const support = (await request('POST', `/api/w/${w}/conversations`, { nome: 'suporte' })).dados
    const x = await request('PATCH', `/api/w/${w}/conversations/${support.id}`, { nome: 'Geral' })
    expect(x.status).toBe(409)
    expect(
      (await request('PATCH', `/api/w/${w}/conversations/${support.id}`, { nome: 'suporte' })).status,
    ).toBe(200)
  })
})

describe('channels: who replies without @', () => {
  test('by the name at the start, in the agent thread and, with a single agent in the channel, it', async () => {
    const r = await request('POST', '/api/account/signup', {
      nome: 'Rafa',
      email: 'rafa-semarroba@ex.com',
      senha: '12345678',
    })
    const w = r.dados.workspaces[0].id
    const seiva = (await request('GET', `/api/w/${w}`)).dados.agentes[0]
    const c = (await request('POST', `/api/w/${w}/conversations`, { nome: 'tarefas' })).dados
    const db = database
    db.addParticipant(c.id, { tipo: 'agent', id: seiva.id })
    const runs = async () => {
      await app.motor.idle()
      return (await request('GET', `/api/w/${w}/runs`)).dados.length
    }
    const before = await runs()
    await request('POST', `/api/w/${w}/conversations/${c.id}/messages`, { texto: 'does anyone see this?' })
    expect(await runs()).toBe(before + 1)
    await request('POST', `/api/w/${w}/conversations/${c.id}/messages`, { texto: `${seiva.nome}, e agora?` })
    expect(await runs()).toBe(before + 2)
    const root = db.createMessage({
      conversaId: c.id,
      autorTipo: 'agent',
      autorId: seiva.id,
      texto: 'Abri o PR.',
    })
    await request('POST', `/api/w/${w}/conversations/${c.id}/messages`, {
      texto: 'ficou bom',
      threadId: root.id,
    })
    expect(await runs()).toBe(before + 3)
  })
})
