/** O laço de um projeto no painel de operação: só projetos do time, e o motivo quando falta o GitHub. */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

describe('project loop', () => {
  const dir = temporaryFolder('broto-laco-')
  const database = new Db()
  let app: ReturnType<typeof createApp>
  let cookie = ''
  let ws = ''
  beforeAll(async () => {
    app = createApp({
      config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' }),
      db: database,
      cifra: await createCipher('l'.repeat(32)),
      buscaGithub: (async () => new Response('', { status: 500 })) as unknown as typeof fetch,
    })
    const r = await app.app.request('http://localhost/api/account/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Ana', email: 'ana@laco.test', senha: 'senha-bem-longa-1' }),
    })
    cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
  })
  afterAll(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })
  const request = (repo: string) =>
    app.app.request(`http://localhost/api/w/${ws}/operation/loop?repo=${encodeURIComponent(repo)}`, {
      headers: { cookie },
    })

  test('project the team never verified does not open', async () => {
    expect((await request('outro/repo')).status).toBe(404)
  })

  test('team project without GitHub linked says what to do', async () => {
    database.register({
      workspaceId: ws,
      atorTipo: 'system',
      atorId: null,
      tipo: 'contrato.verificado',
      resumo: 'contrato verificado',
      dados: { repositorio: 'time/app', ok: true },
    })
    const r = (await (await request('time/app')).json()) as { ok: boolean; motivo?: string }
    expect(r.ok).toBe(false)
    expect(r.motivo).toContain('GitHub')
  })
})
