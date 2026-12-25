/** Quem recebe aviso: aparelho de uma sessão válida. Sem rede. */

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  setSystemTime,
  test,
} from 'bun:test'
import { createECDH } from 'node:crypto'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { openAppSession } from './auth'
import { createCipher } from './cipher'

setDefaultTimeout(60_000)

const dir = temporaryFolder('broto-devices-')
const database = new Db()
let created: ReturnType<typeof createApp>

const key = () => {
  const e = createECDH('prime256v1')
  e.generateKeys()
  return e.getPublicKey().toString('base64url')
}
const BROWSER = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/device',
  keys: { p256dh: key(), auth: Buffer.alloc(16, 1).toString('base64url') },
}
const PHONE = 'ExponentPushToken[eeeeeeeeeeeeeeeeeeeeee]'

type Credential = Record<string, string>

const request = async (credential: Credential, method: string, path: string, body?: unknown) => {
  const r = await created.app.request(`http://localhost${path}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...credential },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  // biome-ignore lint/suspicious/noExplicitAny: resposta de teste, conferida com expect
  return { status: r.status, dados: (await r.json().catch(() => null)) as any, headers: r.headers }
}

const ANA = { email: 'ana@devices.test', senha: 'senha-bem-longa-1' }
const cookieOf = (headers: Headers) => ({ cookie: (headers.get('set-cookie') ?? '').split(';')[0] ?? '' })
const signIn = async () => cookieOf((await request({}, 'POST', '/api/account/sign-in', ANA)).headers)
const ana = () => {
  const p = database.personByEmail(ANA.email)
  if (!p) throw new Error('sem pessoa')
  return p
}
const app = (): Credential => ({
  authorization: `Bearer ${openAppSession(database, ana(), 3600_000, 'celular')}`,
})
const receiving = () =>
  database
    .pushOf(ana().id)
    .map((d) => d.endpoint)
    .sort()
const BOTH = [`expo:${PHONE}`, BROWSER.endpoint]

let elsewhere: Credential

const register = async () => {
  const browser = await signIn()
  const phone = app()
  expect((await request(browser, 'POST', '/api/push/subscriptions', BROWSER)).status).toBe(200)
  expect((await request(phone, 'POST', '/api/push/app', { token: PHONE })).status).toBe(200)
  expect(receiving()).toEqual(BOTH)
  return { browser, phone }
}

const otherSessions = async () =>
  (
    (await request(elsewhere, 'GET', '/api/account/sessions')).dados as { id: string; atual: boolean }[]
  ).filter((s) => !s.atual)

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  created = createApp({ config: cfg, db: database, cifra: await createCipher('s'.repeat(32)) })
  const r = await request({}, 'POST', '/api/account/signup', { nome: 'Ana', ...ANA })
  elsewhere = cookieOf(r.headers)
})
beforeEach(async () => {
  setSystemTime()
  for (const s of await otherSessions()) await request(elsewhere, 'DELETE', `/api/account/sessions/${s.id}`)
  database.deletePush(BROWSER.endpoint)
  database.deletePush(`expo:${PHONE}`)
})
afterAll(() => {
  setSystemTime()
  created.encerra()
  rmSync(dir, { recursive: true, force: true })
})

describe('devices that receive notices', () => {
  test('a session ended elsewhere stops the app and the web', async () => {
    await register()
    for (const s of await otherSessions())
      expect((await request(elsewhere, 'DELETE', `/api/account/sessions/${s.id}`)).status).toBe(200)
    expect(receiving()).toEqual([])
    expect((await request(elsewhere, 'GET', '/api/push/subscriptions')).dados.aparelhos).toEqual([])
    expect((await request(elsewhere, 'POST', '/api/push/test')).status).toBe(409)
  })

  test('ending the other sessions on a password change stops them', async () => {
    await register()
    const r = await request(elsewhere, 'POST', '/api/account/password', {
      atual: ANA.senha,
      nova: ANA.senha,
    })
    expect(r.status).toBe(200)
    expect(receiving()).toEqual([])
  })

  test('an expired session receives nothing, without the device calling', async () => {
    await register()
    setSystemTime(new Date(Date.now() + 31 * 86_400_000))
    expect(receiving()).toEqual([])
  })

  test('signing out stops the device that left, and only it', async () => {
    const { browser, phone } = await register()
    expect((await request(browser, 'POST', '/api/account/sign-out', {})).status).toBe(200)
    expect(receiving()).toEqual([`expo:${PHONE}`])
    expect((await request(phone, 'POST', '/api/account/sign-out', {})).status).toBe(200)
    expect(receiving()).toEqual([])
  })

  test('a subscription from before, without a session, waits for the app to open again', async () => {
    database.savePush(ana().id, { endpoint: BROWSER.endpoint, ...BROWSER.keys })
    expect(receiving()).toEqual([])
    const r = await request(await signIn(), 'POST', '/api/push/subscriptions/renew', {
      endpoint: BROWSER.endpoint,
    })
    expect(r.status).toBe(200)
    expect(receiving()).toEqual([BROWSER.endpoint])
  })

  test('signing in again resumes, and renewing never brings back a removed device', async () => {
    const { browser } = await register()
    await request(browser, 'POST', '/api/account/sign-out', {})
    const again = await signIn()
    await request(again, 'POST', '/api/push/subscriptions/renew', { endpoint: BROWSER.endpoint })
    await request(app(), 'POST', '/api/push/app', { token: PHONE })
    expect(receiving()).toEqual(BOTH)
    await request(again, 'DELETE', '/api/push/subscriptions', { endpoint: BROWSER.endpoint })
    await request(again, 'POST', '/api/push/subscriptions/renew', { endpoint: BROWSER.endpoint })
    expect(receiving()).toEqual([`expo:${PHONE}`])
  })

  test('renewing does not take the device of another person', async () => {
    await register()
    const other = database.createPerson('beto@devices.test', 'Beto', 'x')
    const beto = { authorization: `Bearer ${openAppSession(database, other, 3600_000, 'celular')}` }
    const r = await request(beto, 'POST', '/api/push/subscriptions/renew', { endpoint: BROWSER.endpoint })
    expect(r.status).toBe(200)
    expect((await request(beto, 'GET', '/api/push/subscriptions')).dados.aparelhos).toEqual([])
    expect(receiving()).toEqual(BOTH)
  })
})
