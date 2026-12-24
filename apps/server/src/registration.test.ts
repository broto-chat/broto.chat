import { afterAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config, openRegistration } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dirs: string[] = []
const apps: ReturnType<typeof createApp>[] = []
afterAll(() => {
  for (const a of apps) a.encerra()
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
})

const boot = async (env: Record<string, string>) => {
  const dir = temporaryFolder('broto-cadastro-')
  dirs.push(dir)
  const a = createApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', ...env }),
    db: new Db(),
    cifra: await createCipher('c'.repeat(32)),
  })
  apps.push(a)
  const request = (path: string, body: unknown, cookie = '') =>
    a.app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    })
  const cadastra = (email: string, invite?: string) =>
    request('/api/account/signup', {
      nome: 'Pessoa Teste',
      email,
      senha: 'senha-bem-longa-1',
      convite: invite,
    })
  return { pede: request, cadastra }
}

describe('openRegistration (config)', () => {
  test('default: open on a local address, closed on a public one; the variable wins', () => {
    expect(openRegistration(config({ PUBLIC_URL: 'http://localhost:3000' }))).toBe(true)
    expect(openRegistration(config({ PUBLIC_URL: 'http://192.168.0.5:3000' }))).toBe(true)
    expect(openRegistration(config({ PUBLIC_URL: 'https://mac.tailnet.ts.net' }))).toBe(false)
    expect(
      openRegistration(config({ PUBLIC_URL: 'https://mac.tailnet.ts.net', CADASTRO_ABERTO: 'true' })),
    ).toBe(true)
    expect(openRegistration(config({ PUBLIC_URL: 'http://localhost:3000', CADASTRO_ABERTO: 'false' }))).toBe(
      false,
    )
  })
})

describe('closed signup (public address)', () => {
  test('first access gets in; afterwards, without an invite, 403; with an invite, gets in', async () => {
    const s = await boot({ PUBLIC_URL: 'https://mac.tailnet.ts.net' })
    const owner = await s.cadastra('dona@exemplo.com')
    expect(owner.status).toBe(201)
    const cookie = (owner.headers.get('set-cookie') ?? '').split(';')[0] as string
    const { workspaces } = (await owner.json()) as { workspaces: { id: string }[] }
    expect((await s.cadastra('estranho@exemplo.com')).status).toBe(403)
    const cv = await s.pede(
      `/api/w/${workspaces[0]?.id}/invites`,
      { email: 'amigo@exemplo.com', cargo: 'membro' },
      cookie,
    )
    const token = ((await cv.json()) as { link: string }).link.split('/convite/')[1]
    expect((await s.cadastra('amigo@exemplo.com', token)).status).toBe(201)
  })
})

describe('open signup (local address)', () => {
  test('anyone creates an account without an invite', async () => {
    const s = await boot({ PUBLIC_URL: 'http://localhost:3000' })
    expect((await s.cadastra('a@exemplo.com')).status).toBe(201)
    expect((await s.cadastra('b@exemplo.com')).status).toBe(201)
  })
  test('CADASTRO_ABERTO=false closes even on a local address', async () => {
    const s = await boot({ PUBLIC_URL: 'http://localhost:3000', CADASTRO_ABERTO: 'false' })
    expect((await s.cadastra('a@exemplo.com')).status).toBe(201)
    expect((await s.cadastra('b@exemplo.com')).status).toBe(403)
  })
})
