import { afterAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const PASSWORD = 'senha-bem-longa-1'
const dirs: string[] = []
const apps: { encerra: () => void }[] = []

afterAll(() => {
  for (const a of apps) a.encerra()
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
})

async function server() {
  const dir = temporaryFolder('broto-server-owner-')
  dirs.push(dir)
  const created = createApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', CADASTRO_ABERTO: 'true' }),
    db: new Db(),
    cifra: await createCipher('s'.repeat(32)),
  })
  apps.push(created)
  const request = (method: string, path: string, cookie = '', body?: unknown) =>
    created.app.request(path, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  const signUp = async (email: string) => {
    const r = await request('POST', '/api/account/signup', '', {
      nome: 'Pessoa',
      email,
      senha: PASSWORD,
    })
    const data = (await r.json()) as { workspaces: { id: string; nome: string }[] }
    const [team] = data.workspaces
    if (!team) throw new Error('signup without a team')
    return { cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] as string, team }
  }
  const ownerStatus = async (cookie: string) => (await request('GET', '/api/server/disk/free', cookie)).status
  return { request, signUp, ownerStatus }
}

test('the server role does not depend on which teams exist', async () => {
  const { request, signUp, ownerStatus } = await server()
  const owner = await signUp('owner@x.com')
  const other = await signUp('other@x.com')

  const gone = await request('DELETE', `/api/w/${owner.team.id}`, owner.cookie, {
    confirma: owner.team.nome,
  })

  expect(gone.status).toBe(200)
  expect(await ownerStatus(other.cookie)).toBe(403)
  expect(await ownerStatus(owner.cookie)).toBe(200)
}, 30_000)

test('the server role stays with the recorded account', async () => {
  const { request, signUp, ownerStatus } = await server()
  const owner = await signUp('owner@x.com')
  const other = await signUp('other@x.com')

  const gone = await request('DELETE', '/api/account', owner.cookie, { senha: PASSWORD, confirma: true })

  expect(gone.status).toBe(200)
  expect(await ownerStatus(other.cookie)).toBe(403)
  expect(await ownerStatus((await signUp('late@x.com')).cookie)).toBe(403)
}, 30_000)
