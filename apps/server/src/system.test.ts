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

const request = (path: string, token?: string, body?: unknown) =>
  app.request(`/api/system/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { 'x-broto-app': token } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })

test('the computer app routes only open with its token', async () => {
  expect((await request('state')).status).toBe(404)
  expect((await request('state', 'b'.repeat(40))).status).toBe(404)
  const r = await request('state', TOKEN)
  expect(r.status).toBe(200)
  expect(await r.json()).toEqual({ trabalhando: 0 })
})

test('the database copy goes to a .db file at an absolute path', async () => {
  const destination = join(dir, 'copia.db')
  expect((await request('backup', TOKEN, { destino: 'relativo.db' })).status).toBe(400)
  expect((await request('backup', TOKEN, { destino: join(dir, 'x.txt') })).status).toBe(400)
  expect((await request('backup', TOKEN, { destino: destination })).status).toBe(200)
  expect(existsSync(destination)).toBe(true)
  const copy = new Db(destination)
  expect(copy.allWorkspaces()).toEqual([])
  copy.close()
})

test('health says it is broto.chat', async () => {
  expect(await (await app.request('/api/health')).json()).toMatchObject({ ok: true, app: 'broto.chat' })
})
