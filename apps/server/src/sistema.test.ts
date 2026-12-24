import { afterAll, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-sistema-')
const TOKEN = 'a'.repeat(40)
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', APP_TOKEN: TOKEN })
const { app, encerra } = createApp({ config: cfg, db: new Db(), cifra: await createCipher('z'.repeat(32)) })
afterAll(() => {
  encerra()
  rmSync(dir, { recursive: true, force: true })
})

const pede = (caminho: string, token?: string, corpo?: unknown) =>
  app.request(`/api/system/${caminho}`, {
    method: corpo ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { 'x-broto-app': token } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })

test('the computer app routes only open with its token', async () => {
  expect((await pede('state')).status).toBe(404)
  expect((await pede('state', 'b'.repeat(40))).status).toBe(404)
  const r = await pede('state', TOKEN)
  expect(r.status).toBe(200)
  expect(await r.json()).toEqual({ trabalhando: 0 })
})

test('the database copy goes to a .db file at an absolute path', async () => {
  const destino = join(dir, 'copia.db')
  expect((await pede('backup', TOKEN, { destino: 'relativo.db' })).status).toBe(400)
  expect((await pede('backup', TOKEN, { destino: join(dir, 'x.txt') })).status).toBe(400)
  expect((await pede('backup', TOKEN, { destino })).status).toBe(200)
  expect(existsSync(destino)).toBe(true)
  const copia = new Db(destino)
  expect(copia.allWorkspaces()).toEqual([])
  copia.close()
})

test('health says it is broto.chat', async () => {
  expect(await (await app.request('/api/health')).json()).toMatchObject({ ok: true, app: 'broto.chat' })
})
