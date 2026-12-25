import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-agent-access-')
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

test('only who changes the team settings grants management access to an agent', async () => {
  const ana = browser()
  const bia = browser()
  const ws: string = (
    await ana('POST', '/api/account/signup', { nome: 'Ana', email: 'ana@access.com', senha: '12345678' })
  ).dados.workspaces[0].id
  const invite = await ana('POST', `/api/w/${ws}/invites`, { email: 'bia@access.com' })
  await bia('POST', '/api/account/signup', {
    nome: 'Bia',
    email: 'bia@access.com',
    senha: '12345678',
    convite: invite.dados.link.split('/convite/')[1],
  })
  const base = `/api/w/${ws}/agents`
  const fields = { funcao: 'Apoio', instrucoes: '', provedor: 'ollama', modelo: 'x' }
  const managing = { acessos: { gestao: 'write' } }

  expect((await bia('POST', base, { ...fields, ...managing, nome: 'Duda' })).status).toBe(403)

  const own = await bia('POST', base, { ...fields, nome: 'Nina', acessos: { gestao: 'none' } })
  expect(own.status).toBe(201)
  const mine = `${base}/${own.dados.agente.id}`
  expect((await bia('PATCH', mine, managing)).status).toBe(403)

  const granted = await ana('PATCH', mine, managing)
  expect(granted.status).toBe(200)
  expect((await bia('PATCH', mine, { ...managing, funcao: 'Apoio', instrucoes: '' })).status).toBe(200)
  expect((await bia('POST', `${mine}/duplicate`)).status).toBe(403)

  expect((await ana('POST', `${mine}/duplicate`)).status).toBe(201)
  expect((await ana('POST', base, { ...fields, ...managing, nome: 'Rui' })).status).toBe(201)

  const changesOfMine = async (): Promise<Json[]> =>
    (await ana('GET', `/api/w/${ws}/changes?alvo=${own.dados.agente.id}`)).dados
  await ana('PATCH', mine, { acessos: { gestao: 'none' } })
  const removal = (await changesOfMine()).find((m) => m.depois.acessos?.gestao === 'none')
  expect((await bia('POST', `/api/w/${ws}/changes/${removal.id}/undo`)).status).toBe(403)

  await ana('PATCH', `/api/w/${ws}`, { ajustes: { principalId: own.dados.agente.id } })
  expect((await bia('PATCH', mine, { acessos: {} })).status).toBe(403)
  expect((await ana('PATCH', mine, { acessos: {} })).status).toBe(200)
})

test('the prompt of an agent with management access only changes with the team settings', async () => {
  const eva = browser()
  const leo = browser()
  const ws: string = (
    await eva('POST', '/api/account/signup', { nome: 'Eva', email: 'eva@access.com', senha: '12345678' })
  ).dados.workspaces[0].id
  const invite = await eva('POST', `/api/w/${ws}/invites`, { email: 'leo@access.com' })
  await leo('POST', '/api/account/signup', {
    nome: 'Leo',
    email: 'leo@access.com',
    senha: '12345678',
    convite: invite.dados.link.split('/convite/')[1],
  })
  const file = (instructions: string) => ({
    arquivo: {
      formato: 'broto.time',
      versao: 1,
      origem: { app: 'broto', ref: 'access', nome: 'access' },
      agentes: [{ chave: 'rex', nome: 'Rex', funcao: 'Apoio', instrucoes: instructions, habilidades: [] }],
      habilidades: [],
      canais: [],
      rotinas: [],
      memorias: [],
    },
  })
  expect((await leo('POST', `/api/w/${ws}/team/import`, file('a'))).status).toBe(200)
  const rex = (await eva('GET', `/api/w/${ws}/agents`)).dados.find((a: Json) => a.nome === 'Rex')
  const path = `/api/w/${ws}/agents/${rex.id}`
  const current = async (): Promise<Json> => (await eva('GET', path)).dados.agente
  expect((await leo('PATCH', path, { instrucoes: 'b' })).status).toBe(200)
  const change = (await eva('GET', `/api/w/${ws}/changes?alvo=${rex.id}`)).dados.find(
    (m: Json) => m.depois.instrucoes === 'b',
  )
  await eva('PATCH', path, { acessos: { gestao: 'write' } })

  expect((await leo('PATCH', path, { instrucoes: 'c' })).status).toBe(403)
  expect((await leo('PATCH', path, { funcao: 'Outra' })).status).toBe(403)
  expect((await leo('POST', `/api/w/${ws}/changes/${change.id}/undo`)).status).toBe(403)
  const reimport = await leo('POST', `/api/w/${ws}/team/import`, file('d'))
  expect(reimport.dados.itens).toMatchObject([{ acao: 'pular', motivo: 'sem_ajustes' }])
  const proposal = database.createProposal({
    workspaceId: ws,
    agenteId: rex.id,
    execucaoId: null,
    conversaId: null,
    titulo: 'Novas instruções',
    porque: '',
    itens: [{ tipo: 'alterar_agente', agenteId: rex.id, dados: { instrucoes: 'p' } }],
  })
  expect((await leo('POST', `/api/w/${ws}/proposals/${proposal.id}/apply`)).status).toBe(403)
  expect(await current()).toMatchObject({ instrucoes: 'b', funcao: 'Apoio' })

  expect((await eva('PATCH', path, { instrucoes: 'e' })).status).toBe(200)
  expect((await current()).instrucoes).toBe('e')
})

test('former group names apply on update, import and pending proposals', async () => {
  const ivo = browser()
  const ws: string = (
    await ivo('POST', '/api/account/signup', { nome: 'Ivo', email: 'ivo@access.com', senha: '12345678' })
  ).dados.workspaces[0].id
  const file = (acessos: Record<string, string>) => ({
    arquivo: {
      formato: 'broto.time',
      versao: 1,
      origem: { app: 'broto', ref: 'groups', nome: 'groups' },
      agentes: [{ chave: 'gil', nome: 'Gil', funcao: 'Apoio', instrucoes: '', habilidades: [], acessos }],
      habilidades: [],
      canais: [],
      rotinas: [],
      memorias: [],
    },
  })
  const full = { files: 'write', commands: 'write' }
  const none = { files: 'none', commands: 'none' }
  const former = { arquivos: 'none', comandos: 'none' }
  expect((await ivo('POST', `/api/w/${ws}/team/import`, file(full))).status).toBe(200)
  const gil = (await ivo('GET', `/api/w/${ws}/agents`)).dados.find((a: Json) => a.nome === 'Gil')
  const path = `/api/w/${ws}/agents/${gil.id}`
  const accesses = async (): Promise<Json> => (await ivo('GET', path)).dados.agente.acessos
  const restore = () => ivo('PATCH', path, { acessos: { ...gil.acessos, ...full } })

  await restore()
  expect((await ivo('PATCH', path, { acessos: { ...gil.acessos, ...full, ...former } })).status).toBe(200)
  expect(await accesses()).toMatchObject(none)

  await restore()
  expect((await ivo('POST', `/api/w/${ws}/team/import`, file(former))).status).toBe(200)
  expect(await accesses()).toMatchObject(none)

  await restore()
  const proposal = database.createProposal({
    workspaceId: ws,
    agenteId: gil.id,
    execucaoId: null,
    conversaId: null,
    titulo: 'Acessos',
    porque: '',
    itens: [{ tipo: 'alterar_agente', agenteId: gil.id, dados: { acessos: former as Record<never, never> } }],
  })
  expect((await ivo('POST', `/api/w/${ws}/proposals/${proposal.id}/apply`)).status).toBe(200)
  expect(await accesses()).toMatchObject(none)
})
