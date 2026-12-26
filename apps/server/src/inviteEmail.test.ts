import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-invite-email-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
})
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown, language = 'en') => {
    const r = await app.app.request(path, {
      method,
      headers: { 'content-type': 'application/json', 'accept-language': language, cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, data: (await r.json()) as Record<string, any> }
  }
}

const account = (name: string, email: string, invite?: string) => ({
  nome: name,
  email,
  senha: '12345678',
  ...(invite ? { convite: invite } : {}),
})

describe('an invitation is only for the invited email', () => {
  const owner = browser()
  let ws = ''
  let token = ''

  beforeAll(async () => {
    ws = (await owner('POST', '/api/account/signup', account('Rita', 'rita@acme.com'))).data.workspaces[0].id
    const invite = await owner('POST', `/api/w/${ws}/invites`, { email: 'Caio@Acme.com' })
    token = invite.data.link.split('/convite/')[1]
  })

  test('an account with another email does not join', async () => {
    const other = browser()
    const signed = await other('POST', '/api/account/signup', account('Eva', 'eva@else.com'))
    const r = await other('POST', `/api/invite/${token}/accept`)
    expect(r.status).toBe(403)
    expect(r.data.erro).toContain('invited email')
    expect(database.role(ws, signed.data.pessoa.id)).toBeFalsy()
    expect(database.inviteByToken(token)).not.toBeNull()
  })

  test('signing up with another email creates no account', async () => {
    const r = await browser()('POST', '/api/account/signup', account('Mal', 'mal@else.com', token), 'pt-BR')
    expect(r.status).toBe(403)
    expect(r.data.erro).toContain('e-mail convidado')
    expect(database.personByEmail('mal@else.com')).toBeNull()
  })

  test('the invited email still joins', async () => {
    const r = await browser()('POST', '/api/account/signup', account('Caio', 'CAIO@acme.com', token))
    expect(r.status).toBe(201)
    expect(database.role(ws, r.data.pessoa.id)).toBeTruthy()
  })
})
