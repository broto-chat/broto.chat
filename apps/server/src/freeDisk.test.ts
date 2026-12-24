import { afterAll, expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const { app, encerra } = createApp({
  config: config({
    DATA_DIR: temporaryFolder('broto-disco-livre-'),
    OLLAMA_URL: 'http://127.0.0.1:1',
    CADASTRO_ABERTO: 'true',
  }),
  db: new Db(),
  cifra: await createCipher('d'.repeat(32)),
})
afterAll(() => encerra())

const request = (path: string, cookie = '', method = 'GET', body?: unknown) =>
  app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
const cadastra = async (email: string) =>
  (
    (
      await request('/api/account/signup', '', 'POST', { nome: 'Pessoa', email, senha: 'senha-bem-longa-1' })
    ).headers.get('set-cookie') ?? ''
  ).split(';')[0] as string

test('free disk is only for whoever owns the server', async () => {
  expect((await request('/api/server/disk/free')).status).toBe(401)
  const owner = await cadastra('dona@x.com')
  await request('/api/workspaces', owner, 'POST', { nome: 'Time' })
  const other = await cadastra('outra@x.com')
  await request('/api/workspaces', other, 'POST', { nome: 'Outro time' })
  expect((await request('/api/server/disk/free', other)).status).toBe(403)
  const r = await request('/api/server/disk/free', owner)
  expect(r.status).toBe(200)
  const d = (await r.json()) as { livre: number; total: number; nivel: string }
  expect(d.total).toBeGreaterThan(0)
  expect(['ok', 'quase']).toContain(d.nivel)
}, 30_000)
