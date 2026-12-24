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

beforeAll(async () => {
  app = createApp({ config: cfg, db: new Db(), cifra: await createCipher('z'.repeat(32)) })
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
  const managing = { acessos: { gestao: 'escrever' } }

  expect((await bia('POST', base, { ...fields, ...managing, nome: 'Duda' })).status).toBe(403)

  const own = await bia('POST', base, { ...fields, nome: 'Nina', acessos: { gestao: 'nenhum' } })
  expect(own.status).toBe(201)
  const mine = `${base}/${own.dados.agente.id}`
  expect((await bia('PATCH', mine, managing)).status).toBe(403)

  const granted = await ana('PATCH', mine, managing)
  expect(granted.status).toBe(200)
  expect((await bia('PATCH', mine, { ...managing, funcao: 'Suporte' })).status).toBe(200)
  expect((await bia('POST', `${mine}/duplicate`)).status).toBe(403)

  expect((await ana('POST', `${mine}/duplicate`)).status).toBe(201)
  expect((await ana('POST', base, { ...fields, ...managing, nome: 'Rui' })).status).toBe(201)

  const changesOfMine = async (): Promise<Json[]> =>
    (await ana('GET', `/api/w/${ws}/changes?alvo=${own.dados.agente.id}`)).dados
  await ana('PATCH', mine, { acessos: { gestao: 'nenhum' } })
  const removal = (await changesOfMine()).find((m) => m.depois.acessos?.gestao === 'nenhum')
  expect((await bia('POST', `/api/w/${ws}/changes/${removal.id}/undo`)).status).toBe(403)

  await ana('PATCH', `/api/w/${ws}`, { ajustes: { principalId: own.dados.agente.id } })
  expect((await bia('PATCH', mine, { acessos: {} })).status).toBe(403)
  expect((await ana('PATCH', mine, { acessos: {} })).status).toBe(200)
})
