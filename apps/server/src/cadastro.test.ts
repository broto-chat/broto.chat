import { afterAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { cadastroAberto, config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dirs: string[] = []
const apps: ReturnType<typeof criaApp>[] = []
afterAll(() => {
  for (const a of apps) a.encerra()
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
})

const sobe = async (env: Record<string, string>) => {
  const dir = pastaTemporaria('broto-cadastro-')
  dirs.push(dir)
  const a = criaApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', ...env }),
    db: new Banco(),
    cifra: await criaCifra('c'.repeat(32)),
  })
  apps.push(a)
  const pede = (caminho: string, corpo: unknown, cookie = '') =>
    a.app.request(caminho, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(corpo),
    })
  const cadastra = (email: string, convite?: string) =>
    pede('/api/account/signup', { nome: 'Pessoa Teste', email, senha: 'senha-bem-longa-1', convite })
  return { pede, cadastra }
}

describe('cadastroAberto (config)', () => {
  test('default: open on a local address, closed on a public one; the variable wins', () => {
    expect(cadastroAberto(config({ PUBLIC_URL: 'http://localhost:3000' }))).toBe(true)
    expect(cadastroAberto(config({ PUBLIC_URL: 'http://192.168.0.5:3000' }))).toBe(true)
    expect(cadastroAberto(config({ PUBLIC_URL: 'https://mac.tailnet.ts.net' }))).toBe(false)
    expect(
      cadastroAberto(config({ PUBLIC_URL: 'https://mac.tailnet.ts.net', CADASTRO_ABERTO: 'true' })),
    ).toBe(true)
    expect(cadastroAberto(config({ PUBLIC_URL: 'http://localhost:3000', CADASTRO_ABERTO: 'false' }))).toBe(
      false,
    )
  })
})

describe('closed signup (public address)', () => {
  test('first access gets in; afterwards, without an invite, 403; with an invite, gets in', async () => {
    const s = await sobe({ PUBLIC_URL: 'https://mac.tailnet.ts.net' })
    const dona = await s.cadastra('dona@exemplo.com')
    expect(dona.status).toBe(201)
    const cookie = (dona.headers.get('set-cookie') ?? '').split(';')[0] as string
    const { workspaces } = (await dona.json()) as { workspaces: { id: string }[] }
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
    const s = await sobe({ PUBLIC_URL: 'http://localhost:3000' })
    expect((await s.cadastra('a@exemplo.com')).status).toBe(201)
    expect((await s.cadastra('b@exemplo.com')).status).toBe(201)
  })
  test('CADASTRO_ABERTO=false closes even on a local address', async () => {
    const s = await sobe({ PUBLIC_URL: 'http://localhost:3000', CADASTRO_ABERTO: 'false' })
    expect((await s.cadastra('a@exemplo.com')).status).toBe(201)
    expect((await s.cadastra('b@exemplo.com')).status).toBe(403)
  })
})
