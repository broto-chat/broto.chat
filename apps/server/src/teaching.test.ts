import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-teaching-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
})
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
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

test('skills, memories and routines of a managing agent only change with the team settings', async () => {
  const ana = browser()
  const bia = browser()
  const signup = await ana('POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@teach.com',
    senha: '12345678',
  })
  const ws: string = signup.dados.workspaces[0].id
  const invite = await ana('POST', `/api/w/${ws}/invites`, { email: 'bia@teach.com' })
  await bia('POST', '/api/account/signup', {
    nome: 'Bia',
    email: 'bia@teach.com',
    senha: '12345678',
    convite: invite.dados.link.split('/convite/')[1],
  })
  const base = `/api/w/${ws}`
  const created = await ana('POST', `${base}/agents`, {
    nome: 'Gil',
    funcao: 'Apoio',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
    acessos: { management: 'write' },
  })
  const managing: string = created.dados.agente.id
  const skill = { titulo: 'Fechar', instrucao: 'Feche o dia.' }
  const memory = { texto: 'Relatório em tabela.' }
  const routine = { agenteId: managing, nome: 'Manhã', quando: '0 9 * * *', instrucao: 'Resuma o dia.' }

  expect((await bia('POST', `${base}/skills`, { ...skill, nome: 'a', agenteId: managing })).status).toBe(403)
  expect((await bia('POST', `${base}/agents/${managing}/memories`, memory)).status).toBe(403)
  expect((await bia('POST', `${base}/routines`, routine)).status).toBe(403)

  const team = await bia('POST', `${base}/skills`, { ...skill, nome: 'b' })
  expect(team.dados.estado).toBe('proposed')
  expect(
    (await bia('POST', `${base}/skills/${team.dados.id}/activate`, { confirmo: true, lida: 'x' })).status,
  ).toBe(403)

  const own = await ana('POST', `${base}/skills`, { ...skill, nome: 'c', agenteId: managing })
  expect(own.status).toBe(201)
  expect(own.dados.estado).not.toBe('proposed')
  expect((await bia('PATCH', `${base}/skills/${own.dados.id}`, { instrucao: 'Outra' })).status).toBe(403)
  expect((await bia('PATCH', `${base}/skills/${team.dados.id}`, { agenteId: managing })).status).toBe(403)
  expect((await bia('DELETE', `${base}/skills/${own.dados.id}`)).status).toBe(403)

  const kept = await ana('POST', `${base}/agents/${managing}/memories`, memory)
  expect(kept.status).toBe(201)
  expect((await bia('PATCH', `${base}/memories/${kept.dados.id}`, { texto: 'Outra' })).status).toBe(403)
  expect((await bia('DELETE', `${base}/memories/${kept.dados.id}`)).status).toBe(403)

  const daily = await ana('POST', `${base}/routines`, routine)
  expect(daily.status).toBe(201)
  const path = `${base}/routines/${daily.dados.id}`
  expect((await bia('PATCH', path, { instrucao: 'Outra' })).status).toBe(403)
  expect((await bia('POST', `${path}/run`)).status).toBe(403)
  expect((await bia('DELETE', path)).status).toBe(403)

  const before = database.routine(daily.dados.id)?.instrucao
  expect(before).toBe(routine.instrucao)
  expect((await ana('POST', `${path}/run`)).status).toBe(200)
  const run = database.runs(ws, { rotinaId: daily.dados.id, limite: 1 })[0]
  expect(run?.pessoaId).toBe(database.agent(managing)?.responsavelId ?? null)
})

const mayEditAgents = (ws: string, personId: string) => {
  const role = database.createTeamRole(ws, {
    nome: 'Editor',
    cor: 'verde',
    descricao: '',
    permissoes: ['agentes.editar'],
  })
  database.changeMemberRoles(ws, personId, [role.id])
}

// biome-ignore lint/suspicious/noExplicitAny: test responses, checked with expect
const pair = async (tag: string): Promise<any> => {
  const ana = browser()
  const bia = browser()
  const signup = await ana('POST', '/api/account/signup', {
    nome: 'Ana',
    email: `ana@${tag}.com`,
    senha: '12345678',
  })
  const ws: string = signup.dados.workspaces[0].id
  const base = `/api/w/${ws}`
  const invite = await ana('POST', `${base}/invites`, { email: `bia@${tag}.com` })
  const joined = await bia('POST', '/api/account/signup', {
    nome: 'Bia',
    email: `bia@${tag}.com`,
    senha: '12345678',
    convite: invite.dados.link.split('/convite/')[1],
  })
  return { ana, bia, ws, base, member: joined.dados.pessoa.id as string }
}

test('a routine written by a member runs in their name, not in the owner name', async () => {
  const { ana, bia, ws, base, member } = await pair('limit')
  mayEditAgents(ws, member)
  await ana('POST', `${base}/agents`, {
    nome: 'Gil',
    funcao: 'Apoio',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
    acessos: { management: 'write' },
  })
  const plain: string = (
    await ana('POST', `${base}/agents`, {
      nome: 'Nina',
      funcao: 'Apoio',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      acessos: { management: 'none' },
    })
  ).dados.agente.id
  const owner = database.agent(plain)?.responsavelId
  const routine = { agenteId: plain, nome: 'Manhã', quando: '0 9 * * *', instrucao: 'Resuma o dia.' }
  const runAs = async (id: string) => {
    expect((await ana('POST', `${base}/routines/${id}/run`)).status).toBe(200)
    return database.runs(ws, { rotinaId: id, limite: 1 })[0]?.pessoaId
  }

  const theirs = await bia('POST', `${base}/routines`, routine)
  expect(theirs.status).toBe(201)
  expect(await runAs(theirs.dados.id)).toBe(member)

  const hers = await ana('POST', `${base}/routines`, routine)
  expect(database.routine(hers.dados.id)?.limitedTo).toBeUndefined()
  await bia('PATCH', `${base}/routines/${hers.dados.id}`, { instrucao: 'Salve uma habilidade.' })
  expect(database.routine(hers.dados.id)?.limitedTo).toBe(member)

  await ana('PATCH', `${base}/routines/${theirs.dados.id}`, { quando: '0 10 * * *' })
  expect(database.routine(theirs.dados.id)?.limitedTo).toBe(member)
  await ana('PATCH', `${base}/routines/${theirs.dados.id}`, {
    quando: '0 11 * * *',
    instrucao: `  ${routine.instrucao}\r\n`,
  })
  expect(database.routine(theirs.dados.id)?.limitedTo).toBe(member)

  await ana('PATCH', `${base}/routines/${theirs.dados.id}`, { instrucao: 'Revisada.' })
  expect(database.routine(theirs.dados.id)?.limitedTo).toBeUndefined()
  expect(owner).not.toBe(member)
})

test('importing again does not move a skill into an agent that became managing', async () => {
  const { ana, bia, ws, base } = await pair('move')
  const file = (skillOf: 'rex' | 'gil', text: string) => ({
    arquivo: {
      formato: 'broto.time',
      versao: 1,
      origem: { app: 'broto', ref: 'move', nome: 'move' },
      agentes: ['rex', 'gil'].map((key) => ({
        chave: key,
        nome: key,
        funcao: 'Apoio',
        instrucoes: '',
        habilidades: key === skillOf ? ['fechar'] : [],
      })),
      habilidades: [
        { chave: 'fechar', markdown: `---\nname: fechar\ndescription: Fecha o dia\n---\n${text}` },
      ],
      canais: [],
      rotinas: [],
      memorias: [],
    },
  })
  for (const a of (await ana('GET', `${base}/agents`)).dados) {
    await ana('PATCH', `${base}/agents/${a.id}`, { acessos: { management: 'none' } })
    await ana('PATCH', `${base}`, { ajustes: { principalId: null } })
  }
  const first = await bia('POST', `${base}/team/import`, file('rex', 'a'))
  expect(first.status).toBe(200)
  expect(first.dados.itens).toContainEqual(expect.objectContaining({ tipo: 'habilidade', acao: 'criar' }))
  const agents = (await ana('GET', `${base}/agents`)).dados
  const id = (name: string): string => agents.find((a: Json) => a.nome === name).id
  await ana('PATCH', `${base}/agents/${id('gil')}`, { acessos: { management: 'write' } })
  expect((await bia('POST', `${base}/team/import`, file('gil', 'b'))).status).toBe(200)
  expect(database.skillByName(ws, 'fechar', true)?.agenteId).toBe(id('rex'))
})

test('importing again with only another schedule keeps the routine in the member name', async () => {
  const { ana, bia, ws, base, member } = await pair('when')
  mayEditAgents(ws, member)
  const file = (when: string, instruction: string) => ({
    arquivo: {
      formato: 'broto.time',
      versao: 1,
      origem: { app: 'broto', ref: 'when', nome: 'when' },
      agentes: [{ chave: 'sol', nome: 'sol', funcao: 'Apoio', instrucoes: '', habilidades: [] }],
      habilidades: [],
      canais: [],
      rotinas: [{ chave: 'dia', nome: 'Dia', agente: 'sol', quando: when, instrucao: instruction }],
      memorias: [],
    },
  })
  expect((await ana('POST', `${base}/team/import`, file('0 9 * * *', 'Resuma o dia.'))).status).toBe(200)
  const routine = () => database.routines(ws).find((r) => r.nome === 'Dia')
  await bia('PATCH', `${base}/routines/${routine()?.id}`, { instrucao: 'Salve uma habilidade.' })
  expect(routine()?.limitedTo).toBe(member)
  const again = await ana('POST', `${base}/team/import`, file('0 10 * * *', 'Salve uma habilidade.'))
  expect(again.status).toBe(200)
  expect(routine()?.quando).toBe('0 10 * * *')
  expect(routine()?.limitedTo).toBe(member)
})
