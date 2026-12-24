import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-network-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', CADASTRO_ABERTO: 'true' })
const db = new Db()
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  app = createApp({ config: cfg, db, cifra: await createCipher('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

async function signup(email: string) {
  const headers = { 'content-type': 'application/json' }
  const r = await app.app.request('/api/account/signup', {
    method: 'POST',
    headers,
    body: JSON.stringify({ nome: 'Rita', email, senha: '12345678' }),
  })
  const cookie = r.headers.get('set-cookie')?.split(';')[0] ?? ''
  const ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id
  return (networkExceptions: string[]) =>
    app.app.request(`/api/w/${ws}`, {
      method: 'PATCH',
      headers: { ...headers, cookie },
      body: JSON.stringify({ ajustes: { networkExceptions } }),
    })
}

test('only the server owner opens the internal network, and it leaves a trail', async () => {
  const first = await signup('rita@acme.com')
  const second = await signup('caio@other.com')
  expect((await first(['LocalHost:11434'])).status).toBe(200)
  expect((await second(['localhost:11434'])).status).toBe(403)
  expect((await first(['169.254.169.254'])).status).toBe(400)
  const ws = db.allWorkspaces().sort((a, b) => a.criadoEm - b.criadoEm)[0]
  expect(ws?.ajustes.networkExceptions).toEqual(['localhost:11434'])
  expect(db.events(ws?.id ?? '', 50).some((e) => e.tipo === 'workspace.network')).toBe(true)
})
