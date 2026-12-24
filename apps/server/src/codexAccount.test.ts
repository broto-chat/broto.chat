import { afterAll, expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const { app, encerra } = createApp({
  config: config({
    DATA_DIR: temporaryFolder('broto-conta-codex-'),
    OLLAMA_URL: 'http://127.0.0.1:1',
    CADASTRO_ABERTO: 'true',
    CODEX_BIN: '/nao/existe/codex',
  }),
  db: new Db(),
  cifra: await createCipher('x'.repeat(32)),
})
afterAll(() => encerra())

const request = (path: string, cookie = '', method = 'GET', body?: unknown) =>
  app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })

test('Codex account by key gets in like the others, and without a key is refused', async () => {
  const cookie = (
    (
      await request('/api/account/signup', '', 'POST', {
        nome: 'Dona',
        email: 'dona@x.com',
        senha: 'senha-bem-longa-1',
      })
    ).headers.get('set-cookie') ?? ''
  ).split(';')[0] as string
  const created = (await (await request('/api/workspaces', cookie, 'POST', { nome: 'Time' })).json()) as {
    id?: string
    workspace?: { id: string }
  }
  const ws = created.id ?? created.workspace?.id
  expect(ws).toBeTruthy()
  const without = await request(`/api/w/${ws}/ai-accounts`, cookie, 'POST', {
    provedor: 'codex',
    apelido: 'Codex',
  })
  expect(without.status).toBe(400)
  const r = await request(`/api/w/${ws}/ai-accounts`, cookie, 'POST', {
    provedor: 'codex',
    apelido: 'Codex do time',
    credencial: 'sk-proj-1234567890abcdef',
  })
  expect(r.status).toBe(201)
  expect(await r.json()).toMatchObject({ provedor: 'codex', apelido: 'Codex do time', ultimos4: 'cdef' })
  const provider = (await (await request(`/api/w/${ws}/providers`, cookie)).json()) as {
    codex: { instalado: boolean }
  }
  expect(provider.codex.instalado).toBe(false)
  const entrar = await request(`/api/w/${ws}/ai-accounts/codex/sign-in`, cookie, 'POST', {})
  expect(entrar.status).toBe(409)
}, 30_000)
