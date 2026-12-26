import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-own-items-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
})
let app: ReturnType<typeof createApp>
const database = new Db()

beforeEach(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)) })
})
afterEach(() => app.encerra())
afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: test responses, checked with expect
type Json = any

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(path, {
      method,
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

async function team(tag: string) {
  const ana = browser()
  const bia = browser()
  const signup = (
    await ana('POST', '/api/account/signup', { nome: 'Ana', email: `ana@${tag}.com`, senha: '12345678' })
  ).dados
  const ws: string = signup.workspaces[0].id
  const invite = await ana('POST', `/api/w/${ws}/invites`, { email: `bia@${tag}.com` })
  const biaId: string = (
    await bia('POST', '/api/account/signup', {
      nome: 'Bia',
      email: `bia@${tag}.com`,
      senha: '12345678',
      convite: invite.dados.link.split('/convite/')[1],
    })
  ).dados.pessoa.id
  const agent = database.createAgent(ws, {
    nome: 'Otto',
    funcao: 'Financeiro',
    cor: 'verde',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
  })
  const base = `/api/w/${ws}`
  const memories = `${base}/agents/${agent.id}/memories`
  const routines = `${base}/routines`
  const routine = (who: typeof ana, extra: Record<string, unknown> = {}) =>
    who('POST', routines, {
      agenteId: agent.id,
      nome: 'Fechamento',
      quando: '0 9 * * *',
      instrucao: 'Feche o caixa',
      ...extra,
    })
  const memoryAttempts = async (who: typeof ana, id: string) => [
    (await who('PATCH', `${base}/memories/${id}`, { texto: 'Outra coisa' })).status,
    (await who('DELETE', `${base}/memories/${id}`)).status,
  ]
  const routineAttempts = async (who: typeof ana, id: string) => [
    (await who('PATCH', `${routines}/${id}`, { instrucao: 'Outra coisa' })).status,
    (await who('PATCH', `${routines}/${id}`, { ativa: false })).status,
    (await who('POST', `${routines}/${id}/run`)).status,
    (await who('POST', `${routines}/${id}/new-url`)).status,
    (await who('DELETE', `${routines}/${id}`)).status,
  ]
  return { ana, bia, ws, biaId, agent, base, memories, routines, routine, memoryAttempts, routineAttempts }
}

test('a member cannot change a memory someone else or the agent created', async () => {
  const t = await team('memory-other')
  const byAna = (await t.ana('POST', t.memories, { texto: 'Caixa fecha na sexta' })).dados
  const byAgent = database.createMemory({
    workspaceId: t.ws,
    agenteId: t.agent.id,
    texto: 'Prefere planilha',
    origem: 'agent',
  })
  expect(await t.memoryAttempts(t.bia, byAna.id)).toEqual([403, 403])
  expect(await t.memoryAttempts(t.bia, byAgent.id)).toEqual([403, 403])
  expect(database.memories(t.agent.id).map((m) => m.texto)).toEqual([
    'Caixa fecha na sexta',
    'Prefere planilha',
  ])
})

test('a member creates a memory and keeps changing it, and so does who looks after the agent', async () => {
  const t = await team('memory-own')
  const created = await t.bia('POST', t.memories, { texto: 'Nota' })
  expect(created.status).toBe(201)
  expect(created.dados.createdBy).toBe(t.biaId)
  expect((await t.bia('PATCH', `${t.base}/memories/${created.dados.id}`, { texto: 'Nova' })).status).toBe(200)
  expect(await t.memoryAttempts(t.ana, created.dados.id)).toEqual([200, 200])
  const own = (await t.bia('POST', t.memories, { texto: 'Minha' })).dados
  expect((await t.bia('DELETE', `${t.base}/memories/${own.id}`)).status).toBe(200)
})

test('a member cannot change, run, pause or readdress a routine someone else created', async () => {
  const t = await team('routine-other')
  const byAna = (await t.routine(t.ana, { gatilho: 'webhook', quando: '' })).dados
  const before = database.routine(byAna.id)
  expect(await t.routineAttempts(t.bia, byAna.id)).toEqual([403, 403, 403, 403, 403])
  expect(database.routine(byAna.id)).toEqual(before)
  expect(database.runs(t.ws, { rotinaId: byAna.id })).toHaveLength(0)
})

test('a member creates a routine and keeps changing it, and so does who looks after the agent', async () => {
  const t = await team('routine-own')
  const created = await t.routine(t.bia, { gatilho: 'webhook', quando: '' })
  expect(created.status).toBe(201)
  expect(created.dados.createdBy).toBe(t.biaId)
  expect(await t.routineAttempts(t.bia, created.dados.id)).toEqual([200, 200, 200, 200, 200])
  const second = (await t.routine(t.bia, { gatilho: 'webhook', quando: '' })).dados
  expect(await t.routineAttempts(t.ana, second.id)).toEqual([200, 200, 200, 200, 200])
})

test('the member who looks after the agent changes what others created', async () => {
  const t = await team('owner')
  database.updateAgent(t.agent.id, { responsavelId: t.biaId })
  const memory = (await t.ana('POST', t.memories, { texto: 'Nota' })).dados
  const routine = (await t.routine(t.ana, { gatilho: 'webhook', quando: '' })).dados
  expect(await t.memoryAttempts(t.bia, memory.id)).toEqual([200, 200])
  expect(await t.routineAttempts(t.bia, routine.id)).toEqual([200, 200, 200, 200, 200])
})

test('importing again only touches what the person may change', async () => {
  const t = await team('reimport')
  const role = database.createTeamRole(t.ws, {
    nome: 'Importa',
    cor: 'verde',
    descricao: '',
    permissoes: ['agentes.criar'],
  })
  database.changeMemberRoles(t.ws, t.biaId, [role.id])
  const file = (text: string) => ({
    arquivo: {
      formato: 'broto.time',
      versao: 1,
      origem: { app: 'broto', ref: 'own', nome: 'own' },
      agentes: [{ chave: 'rex', nome: 'Rex', funcao: 'Apoio', instrucoes: 'a', habilidades: [] }],
      habilidades: [],
      canais: [],
      rotinas: [{ chave: 'r', agente: 'rex', nome: 'Resumo', quando: '0 9 * * *', instrucao: text }],
      memorias: [{ chave: 'm', agente: 'rex', texto: text }],
    },
  })
  const load = async (text: string) => {
    const r = await t.bia('POST', `${t.base}/team/import`, file(text))
    expect(r.status).toBe(200)
    return (r.dados.itens as Json[]).filter((i) => i.tipo !== 'agente')
  }
  await load('um')
  const rex = database.agents(t.ws).find((a) => a.nome === 'Rex') as { id: string }
  const state = () => [
    database.memories(rex.id).map((m) => m.texto),
    database
      .routines(t.ws)
      .filter((r) => r.agenteId === rex.id)
      .map((r) => r.instrucao),
  ]
  expect(database.memories(rex.id)[0]?.createdBy).toBe(t.biaId)

  database.updateAgent(rex.id, { responsavelId: null })
  expect(await load('dois')).toMatchObject([{ acao: 'atualizar' }, { acao: 'atualizar' }])
  expect(state()).toEqual([['dois'], ['dois']])

  database.updateAgent(rex.id, { quemFala: { todos: false, pessoas: [], cargos: [] } })
  expect(await load('tres')).toMatchObject([
    { acao: 'pular', motivo: 'sem_acesso' },
    { acao: 'pular', motivo: 'sem_acesso' },
  ])
  expect(state()).toEqual([['dois'], ['dois']])

  database.updateAgent(rex.id, { quemFala: { todos: true, pessoas: [], cargos: [] } })
  database.sql.exec('UPDATE memories SET created_by = NULL')
  database.sql.exec('UPDATE routines SET created_by = NULL')
  expect(await load('quatro')).toMatchObject([
    { acao: 'pular', motivo: 'sem_acesso' },
    { acao: 'pular', motivo: 'sem_acesso' },
  ])
  expect(state()).toEqual([['dois'], ['dois']])

  database.updateAgent(rex.id, { responsavelId: t.biaId })
  database.changeMemberView(t.ws, t.biaId, { escopo: 'proprio' })
  expect(await load('cinco')).toMatchObject([{ acao: 'atualizar' }, { acao: 'atualizar' }])
  expect(state()).toEqual([['cinco'], ['cinco']])
})

test('undoing the creation of a routine follows the rule of deleting it', async () => {
  const t = await team('undo')
  const managed = () => {
    const routine = database.createRoutine({
      workspaceId: t.ws,
      agenteId: t.agent.id,
      nome: 'Fechamento',
      quando: '0 9 * * *',
      instrucao: 'Feche o caixa',
      limitedTo: null,
      proximaEm: null,
    })
    const change = database.registerChange({
      workspaceId: t.ws,
      alvoTipo: 'rotina',
      alvoId: routine.id,
      alvoNome: routine.nome,
      acao: 'criar',
      autorTipo: 'agent',
      autorId: t.agent.id,
      emNomeDe: t.biaId,
      execucaoId: null,
      propostaId: null,
      motivo: '',
      antes: null,
      depois: {},
    })
    return { routine, undo: `${t.base}/changes/${change.id}/undo` }
  }
  const first = managed()
  expect((await t.bia('POST', first.undo)).status).toBe(403)
  expect(database.routine(first.routine.id)).toBeTruthy()
  expect((await t.ana('POST', first.undo)).status).toBe(200)
  expect(database.routine(first.routine.id)).toBeNull()

  const second = managed()
  database.sql.exec('UPDATE routines SET created_by = ? WHERE id = ?', [t.biaId, second.routine.id])
  database.updateAgent(t.agent.id, { quemFala: { todos: false, pessoas: [], cargos: [] } })
  expect((await t.bia('POST', second.undo)).status).toBe(403)
  expect(database.routine(second.routine.id)).toBeTruthy()
  database.updateAgent(t.agent.id, { quemFala: { todos: true, pessoas: [], cargos: [] } })
  expect((await t.bia('POST', second.undo)).status).toBe(200)
})

const newAgent = {
  nome: 'Nina',
  funcao: 'Vendas',
  cor: 'vert',
  instrucoes: '',
  provedor: 'ollama',
  modelo: 'x',
}

const active = (ws: string, id: string) => database.agents(ws).some((a) => a.id === id)

const creationOf = (ws: string, agentId: string) =>
  database.changes(ws, { alvoId: agentId }).find((c) => c.acao === 'criar')?.id ?? ''

test('a member cannot undo the creation of an agent someone else looks after', async () => {
  const t = await team('agent-other')
  const created = (await t.ana('POST', `${t.base}/agents`, newAgent)).dados.agente
  const undo = `${t.base}/changes/${creationOf(t.ws, created.id)}/undo`
  expect((await t.bia('POST', undo)).status).toBe(403)
  expect(active(t.ws, created.id)).toBe(true)
  expect((await t.ana('POST', undo)).status).toBe(200)
  expect(active(t.ws, created.id)).toBe(false)
})

test('whoever looks after an agent undoes its creation', async () => {
  const t = await team('agent-own')
  const created = (await t.bia('POST', `${t.base}/agents`, newAgent)).dados.agente
  const undo = `${t.base}/changes/${creationOf(t.ws, created.id)}/undo`
  expect((await t.bia('POST', undo)).status).toBe(200)
  expect(active(t.ws, created.id)).toBe(false)
})

test('history lists routine changes only of agents the person sees', async () => {
  const t = await team('history')
  database.changeMemberView(t.ws, t.biaId, { escopo: 'proprio' })
  const mine = database.createAgent(t.ws, {
    ...newAgent,
    cor: 'verde',
    provedor: 'ollama',
    responsavelId: t.biaId,
  })
  const change = (alvoId: string, emNomeDe: string) =>
    database.registerChange({
      workspaceId: t.ws,
      alvoTipo: 'rotina',
      alvoId,
      alvoNome: 'Fechamento',
      acao: 'criar',
      autorTipo: 'person',
      autorId: emNomeDe,
      emNomeDe,
      execucaoId: null,
      propostaId: null,
      motivo: '',
      antes: null,
      depois: {},
    }).id
  const routineOf = (agenteId: string) =>
    database.createRoutine({
      workspaceId: t.ws,
      agenteId,
      nome: 'Fechamento',
      quando: '0 9 * * *',
      instrucao: 'Feche o caixa',
      limitedTo: null,
      proximaEm: null,
    }).id
  const anaId = database.members(t.ws).find((m) => m.id !== t.biaId)?.id ?? ''
  const hidden = change(routineOf(t.agent.id), anaId)
  const seen = change(routineOf(mine.id), anaId)
  const gone = change('gone', anaId)
  const goneOwn = change('gone-too', t.biaId)
  const ids = async (who: typeof t.ana) =>
    ((await who('GET', `${t.base}/changes`)).dados as { id: string }[]).map((c) => c.id)
  const forBia = await ids(t.bia)
  expect(forBia).toContain(seen)
  expect(forBia).toContain(goneOwn)
  expect(forBia).not.toContain(hidden)
  expect(forBia).not.toContain(gone)
  expect(await ids(t.ana)).toEqual(expect.arrayContaining([hidden, seen, gone, goneOwn]))
})
