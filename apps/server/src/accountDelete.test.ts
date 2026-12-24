import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { totpCode } from './auth'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-apagar-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('y'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie, 'user-agent': 'Mozilla/5.0 Chrome/140' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const type = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: type.includes('json') ? await r.json() : await r.text() }
  }
}

describe('delete your own account (#635)', () => {
  test('asks for the password, locks the sole owner with a team and deletes the rest', async () => {
    const ana = browser()
    const r = await ana('POST', '/api/account/signup', {
      nome: 'Ana',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    const ws = r.dados.workspaces[0].id
    const personId = database.personByEmail('ana@ex.com')?.id

    // sem confirmar ou com senha errada: nada acontece
    expect((await ana('DELETE', '/api/account', { senha: '12345678' })).status).toBe(400)
    expect((await ana('DELETE', '/api/account', { senha: 'errada123', confirma: true })).status).toBe(403)

    // dono único com mais gente no time: trava e diz qual workspace
    const bia = database.createPerson('bia@ex.com', 'Bia', 'x')
    database.addMember(ws, bia.id, 'member')
    const lock = await ana('DELETE', '/api/account', { senha: '12345678', confirma: true })
    expect(lock.status).toBe(409)
    expect(lock.dados.workspaces[0].id).toBe(ws)

    // passando a posse, a conta some e o workspace fica com a Bia
    database.changeRole(ws, bia.id, 'owner')
    const ok = await ana('DELETE', '/api/account', { senha: '12345678', confirma: true })
    expect(ok.status).toBe(200)
    expect(database.workspace(ws)).not.toBeNull()
    expect(database.members(ws).map((m) => m.id)).toEqual([bia.id])
    expect((await ana('GET', '/api/account')).dados.pessoa).toBeNull()
    expect(
      (await ana('POST', '/api/account/sign-in', { email: 'ana@ex.com', senha: '12345678' })).status,
    ).toBe(401)
    expect(database.person(personId ?? '')).toBeNull()
  })

  test('sole owner and only on the team deletes the workspace too', async () => {
    const leo = browser()
    const r = await leo('POST', '/api/account/signup', {
      nome: 'Leo',
      email: 'leo@ex.com',
      senha: '12345678',
    })
    const ws = r.dados.workspaces[0].id
    const ok = await leo('DELETE', '/api/account', { senha: '12345678', confirma: true })
    expect(ok.status).toBe(200)
    expect(database.workspace(ws)).toBeNull()
  })

  test('with 2FA on, the password alone does not delete; with the code it does', async () => {
    const zeca = browser()
    await zeca('POST', '/api/account/signup', { nome: 'Zeca', email: 'zeca@ex.com', senha: '12345678' })
    const i = await zeca('POST', '/api/account/two-factor/start')
    await zeca('POST', '/api/account/two-factor/enable', {
      segredo: i.dados.segredo,
      codigo: totpCode(i.dados.segredo, Date.now() - 30_000),
    })
    const without = await zeca('DELETE', '/api/account', { senha: '12345678', confirma: true })
    expect(without.status).toBe(401)
    expect(without.dados.precisaCodigo).toBe(true)
    expect(database.personByEmail('zeca@ex.com')).not.toBeNull()
    const using = await zeca('DELETE', '/api/account', {
      senha: '12345678',
      confirma: true,
      codigo: totpCode(i.dados.segredo, Date.now() + 30_000),
    })
    expect(using.status).toBe(200)
    expect(database.personByEmail('zeca@ex.com')).toBeNull()
  })
})
