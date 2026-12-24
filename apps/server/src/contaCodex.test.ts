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

const pede = (caminho: string, cookie = '', metodo = 'GET', corpo?: unknown) =>
  app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })

test('Codex account by key gets in like the others, and without a key is refused', async () => {
  const cookie = (
    (
      await pede('/api/account/signup', '', 'POST', {
        nome: 'Dona',
        email: 'dona@x.com',
        senha: 'senha-bem-longa-1',
      })
    ).headers.get('set-cookie') ?? ''
  ).split(';')[0] as string
  const criado = (await (await pede('/api/workspaces', cookie, 'POST', { nome: 'Time' })).json()) as {
    id?: string
    workspace?: { id: string }
  }
  const ws = criado.id ?? criado.workspace?.id
  expect(ws).toBeTruthy()
  const sem = await pede(`/api/w/${ws}/ai-accounts`, cookie, 'POST', { provedor: 'codex', apelido: 'Codex' })
  expect(sem.status).toBe(400)
  const r = await pede(`/api/w/${ws}/ai-accounts`, cookie, 'POST', {
    provedor: 'codex',
    apelido: 'Codex do time',
    credencial: 'sk-proj-1234567890abcdef',
  })
  expect(r.status).toBe(201)
  expect(await r.json()).toMatchObject({ provedor: 'codex', apelido: 'Codex do time', ultimos4: 'cdef' })
  const prov = (await (await pede(`/api/w/${ws}/providers`, cookie)).json()) as {
    codex: { instalado: boolean }
  }
  expect(prov.codex.instalado).toBe(false)
  const entrar = await pede(`/api/w/${ws}/ai-accounts/codex/sign-in`, cookie, 'POST', {})
  expect(entrar.status).toBe(409)
}, 30_000)
