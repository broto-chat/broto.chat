import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-testar-conexao-')
const database = new Db()
let app: ReturnType<typeof createApp>
let ws = ''
let connection = ''

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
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
    const type = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: type.includes('json') ? await r.json() : await r.text() }
  }
}

const owner = browser()
const member = browser()

beforeAll(async () => {
  app = createApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' }),
    db: database,
    cifra: await createCipher('x'.repeat(32)),
  })
  const r = await owner('POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@testar.test',
    senha: '12345678',
  })
  ws = r.dados.workspaces[0].id
  const invite = await owner('POST', `/api/w/${ws}/invites`, { email: 'beto@testar.test' })
  const token =
    String(invite.dados.link ?? invite.dados.url ?? '').split('/convite/')[1] ?? invite.dados.token
  await member('POST', '/api/account/signup', {
    nome: 'Beto',
    email: 'beto@testar.test',
    senha: '12345678',
  })
  expect((await member('POST', `/api/invite/${token}/accept`)).status).toBe(200)
  const created = await owner('POST', `/api/w/${ws}/connections`, {
    app: 'atlassian',
    modoToken: 'servico',
    token: 'chave-de-servico',
  })
  connection = created.dados.conexao.id
})
afterAll(async () => {
  await app.apps.encerra()
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('without the permission to connect apps, testing is refused and nothing changes', async () => {
  database.updateConnection(connection, { estado: 'connected', erro: null })
  const before = database.connection(connection)
  const r = await member('POST', `/api/w/${ws}/connections/${connection}/test`)
  expect(r.status).toBe(403)
  expect(database.connection(connection)).toEqual(before)
})

test('with the permission, testing still opens the connection', async () => {
  const r = await owner('POST', `/api/w/${ws}/connections/${connection}/test`)
  expect(r.status).toBe(200)
  expect(r.dados.conexao.id).toBe(connection)
})
