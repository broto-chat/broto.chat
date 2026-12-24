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

const pede = (caminho: string, cookie = '', metodo = 'GET', corpo?: unknown) =>
  app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
const cadastra = async (email: string) =>
  (
    (
      await pede('/api/account/signup', '', 'POST', { nome: 'Pessoa', email, senha: 'senha-bem-longa-1' })
    ).headers.get('set-cookie') ?? ''
  ).split(';')[0] as string

test('free disk is only for whoever owns the server', async () => {
  expect((await pede('/api/server/disk/free')).status).toBe(401)
  const dona = await cadastra('dona@x.com')
  await pede('/api/workspaces', dona, 'POST', { nome: 'Time' })
  const outra = await cadastra('outra@x.com')
  await pede('/api/workspaces', outra, 'POST', { nome: 'Outro time' })
  expect((await pede('/api/server/disk/free', outra)).status).toBe(403)
  const r = await pede('/api/server/disk/free', dona)
  expect(r.status).toBe(200)
  const d = (await r.json()) as { livre: number; total: number; nivel: string }
  expect(d.total).toBeGreaterThan(0)
  expect(['ok', 'quase']).toContain(d.nivel)
}, 30_000)
