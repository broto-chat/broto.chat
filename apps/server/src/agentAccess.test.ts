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
  const managing = { acessos: { management: 'write' } }

  expect((await bia('POST', base, { ...fields, ...managing, nome: 'Duda' })).status).toBe(403)

  const own = await bia('POST', base, { ...fields, nome: 'Nina', acessos: { management: 'none' } })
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
  await ana('PATCH', mine, { acessos: { management: 'none' } })
  const removal = (await changesOfMine()).find((m) => m.depois.acessos?.management === 'none')
  expect((await bia('POST', `/api/w/${ws}/changes/${removal.id}/undo`)).status).toBe(403)

  await ana('PATCH', `/api/w/${ws}`, { ajustes: { principalId: own.dados.agente.id } })
  expect((await bia('PATCH', mine, { acessos: {} })).status).toBe(403)
  expect((await ana('PATCH', mine, { acessos: {} })).status).toBe(200)
})

test('management access asked with the old group id still needs the team settings permission', async () => {
  const ana = browser()
  const bia = browser()
  const ws: string = (
    await ana('POST', '/api/account/signup', { nome: 'Ana', email: 'ana@oldname.com', senha: '12345678' })
  ).dados.workspaces[0].id
  const invite = await ana('POST', `/api/w/${ws}/invites`, { email: 'bia@oldname.com' })
  await bia('POST', '/api/account/signup', {
    nome: 'Bia',
    email: 'bia@oldname.com',
    senha: '12345678',
    convite: invite.dados.link.split('/convite/')[1],
  })
  const base = `/api/w/${ws}/agents`
  const fields = { funcao: 'Apoio', instrucoes: '', provedor: 'ollama', modelo: 'x' }
  expect((await bia('POST', base, { ...fields, nome: 'Duda', acessos: { gestao: 'escrever' } })).status).toBe(
    403,
  )
  const own = await bia('POST', base, { ...fields, nome: 'Nina', acessos: { gestao: 'nenhum' } })
  expect(own.status).toBe(201)
  const mine = `${base}/${own.dados.agente.id}`
  expect((await bia('PATCH', mine, { acessos: { gestao: 'write' } })).status).toBe(403)
  const granted = await ana('PATCH', mine, { acessos: { gestao: 'escrever' } })
  expect(granted.status).toBe(200)
  expect(database.agent(own.dados.agente.id)?.acessos.management).toBe('write')
  expect(database.agent(own.dados.agente.id)?.acessos).not.toHaveProperty('gestao')
})

test('the approved tools and the rules of an agent sent with the old tool names are kept with the new ones', async () => {
  const lia = browser()
  const ws: string = (
    await lia('POST', '/api/account/signup', { nome: 'Lia', email: 'lia@oldname.com', senha: '12345678' })
  ).dados.workspaces[0].id
  const base = `/api/w/${ws}/agents`
  const created = await lia('POST', base, {
    nome: 'Rex',
    funcao: 'Apoio',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
  })
  const id = created.dados.agente.id
  const changed = await lia('PATCH', `${base}/${id}`, {
    sempreAprovado: ['rodar_comando', 'ler_arquivo', 'git__create_issue@abc'],
    autonomia: {
      modo: null,
      regras: [
        { alvo: 'ferramenta:mover_tarefa', decisao: 'negar' },
        { alvo: 'cat:dinheiro', decisao: 'perguntar' },
      ],
      temporario: null,
    },
  })
  expect(changed.status).toBe(200)
  const saved = database.agent(id)
  expect(saved?.sempreAprovado).toEqual(['run_command', 'read_file', 'git__create_issue@abc'])
  expect(saved?.autonomia.regras.map((r) => r.alvo as string)).toEqual([
    'ferramenta:move_task',
    'cat:dinheiro',
  ])
  const raw = database.sql.query('SELECT always_approved, autonomy FROM agents WHERE id = ?').get(id) as {
    always_approved: string
    autonomy: string
  }
  expect(raw.always_approved).not.toContain('rodar_comando')
  expect(raw.autonomy).not.toContain('mover_tarefa')
})

test('a change through the API with the old group names restricts the agent', async () => {
  const noa = browser()
  const ws: string = (
    await noa('POST', '/api/account/signup', { nome: 'Noa', email: 'noa@access.com', senha: '12345678' })
  ).dados.workspaces[0].id
  const base = `/api/w/${ws}/agents`
  const fields = { nome: 'Lis', funcao: 'Apoio', instrucoes: '', provedor: 'ollama', modelo: 'x' }
  const created = await noa('POST', base, { ...fields, acessos: { commands: 'write', files: 'write' } })
  const path = `${base}/${created.dados.agente.id}`
  const changed = await noa('PATCH', path, { acessos: { comandos: 'none', arquivos: 'none' } })
  expect(changed.status).toBe(200)
  expect(database.agent(created.dados.agente.id)?.acessos).toMatchObject({ commands: 'none', files: 'none' })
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
  await eva('PATCH', path, { acessos: { management: 'write' } })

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
