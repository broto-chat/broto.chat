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
    acessos: { gestao: 'escrever' },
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
