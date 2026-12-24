import { expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { createApp } from './app'
import { createCipher } from './cipher'
import { Tickets } from './localInput'

const TOKEN = 'a'.repeat(40)
const LOCAL = { ip: '127.0.0.1' }

async function build(extra: Record<string, string> = {}) {
  const cfg = config({
    DATA_DIR: '/tmp/broto-entrada-local',
    OLLAMA_URL: 'http://127.0.0.1:1',
    APP_TOKEN: TOKEN,
    HOST: '127.0.0.1',
    ENTRAR_NESTE_COMPUTADOR: 'ligado',
    ...extra,
  })
  const db = new Db()
  const r = createApp({ config: cfg, db, cifra: await createCipher('e'.repeat(32)) })
  await r.app.request('/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'dona@x.com', nome: 'Dona', senha: 'senha-bem-longa-1' }),
  })
  const request = (
    path: string,
    o: { env?: object; headers?: Record<string, string>; corpo?: unknown; metodo?: string } = {},
  ) =>
    r.app.request(
      path,
      {
        method: o.metodo ?? (o.corpo ? 'POST' : 'GET'),
        headers: { 'content-type': 'application/json', host: 'localhost:3000', ...o.headers },
        ...(o.corpo ? { body: JSON.stringify(o.corpo) } : {}),
      },
      o.env ?? LOCAL,
    )
  const ticket = async (o = {}) =>
    (
      (await (
        await request('/api/system/local-sign-in', {
          metodo: 'POST',
          headers: { 'x-broto-app': TOKEN },
          ...o,
        })
      ).json()) as { bilhete: string }
    ).bilhete
  return { ...r, db, pede: request, bilhete: ticket }
}

test('signs in to the computer with a ticket, opens a short session and leaves a trail', async () => {
  const { pede, bilhete, db, encerra } = await build()
  const b = await bilhete()
  const r = await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: b } })
  expect(r.status).toBe(200)
  const cookie = r.headers.get('set-cookie') ?? ''
  expect(cookie).toContain('broto_sessao=')
  expect(cookie).toMatch(/Max-Age=28800/)
  const owner = db.oldestPerson()
  expect(owner?.email).toBe('dona@x.com')
  const ws = db.workspacesOf(owner?.id ?? '')[0]
  const events = db.events(ws?.id ?? '')
  const e = events.find((x) => x.tipo === 'conta.entrada_local')
  expect(e?.atorId).toBe(owner?.id)
  expect(JSON.stringify(e)).not.toContain(b)
  // bilhete de uso único
  expect((await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: b } })).status).toBe(401)
  encerra()
})

test('off by default: everything is 404', async () => {
  const { pede, encerra } = await build({ ENTRAR_NESTE_COMPUTADOR: 'desligado' })
  expect(
    (await pede('/api/system/local-sign-in', { metodo: 'POST', headers: { 'x-broto-app': TOKEN } })).status,
  ).toBe(404)
  expect((await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: 'x' } })).status).toBe(404)
  expect(await (await pede('/api/account/sign-in-this-computer')).json()).toEqual({ disponivel: false })
  encerra()
})

test('server open to the network or behind a proxy: denies even with the flag on', async () => {
  for (const extra of [{ HOST: '0.0.0.0' }, { TRUST_PROXY: 'true' }] as Record<string, string>[]) {
    const { pede, encerra } = await build(extra)
    expect(
      (await pede('/api/system/local-sign-in', { metodo: 'POST', headers: { 'x-broto-app': TOKEN } })).status,
    ).toBe(404)
    encerra()
  }
})

test('origin outside loopback, proxy or outside Host: denied', async () => {
  const { pede, bilhete, encerra } = await build()
  const b = await bilhete()
  const attempt = (o: object) => pede('/api/account/sign-in-this-computer', { corpo: { bilhete: b }, ...o })
  expect((await attempt({ env: { ip: '192.168.0.9' } })).status).toBe(404)
  expect((await attempt({ env: {} })).status).toBe(404)
  expect((await attempt({ headers: { 'x-forwarded-for': '8.8.8.8' } })).status).toBe(404)
  expect((await attempt({ headers: { host: 'meu.ts.net' } })).status).toBe(404)
  // sem o app token não se emite bilhete
  expect((await pede('/api/system/local-sign-in', { metodo: 'POST' })).status).toBe(404)
  // o bilhete continua valendo para quem veio certo
  expect((await attempt({})).status).toBe(200)
  encerra()
})

test('expired or made-up ticket: denied', async () => {
  const { pede, bilhete, encerra } = await build()
  const b = await bilhete()
  const real = Date.now
  Date.now = () => real() + 61_000
  try {
    expect((await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: b } })).status).toBe(401)
  } finally {
    Date.now = real
  }
  expect(
    (await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: 'bl_inventado' } })).status,
  ).toBe(401)
  encerra()
})

test('2FA is skipped on this path and the trail marks totpPulado', async () => {
  const { pede, bilhete, db, encerra } = await build()
  const owner = db.oldestPerson()
  db.updatePerson(owner?.id ?? '', { totp: 'SEGREDO' })
  const r = await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: await bilhete() } })
  expect(r.status).toBe(200)
  const ws = db.workspacesOf(owner?.id ?? '')[0]
  const e = db.events(ws?.id ?? '').find((x) => x.tipo === 'conta.entrada_local')
  expect(JSON.stringify(e?.dados)).toContain('"totpPulado":true')
  encerra()
})

test('the session is no longer valid after leaving', async () => {
  const { pede, bilhete, encerra } = await build()
  const r = await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: await bilhete() } })
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const using = { cookie }
  const who = async () =>
    ((await (await pede('/api/account', { headers: using })).json()) as { pessoa: unknown }).pessoa
  expect(await who()).not.toBeNull()
  expect((await pede('/api/account/sign-out', { metodo: 'POST', headers: using })).status).toBe(200)
  expect(await who()).toBeNull()
  encerra()
})

test('the ticket is stored only by hash, never by value', () => {
  const b = new Tickets()
  const t = b.issue()
  const saved = (b as unknown as { m: Map<string, number> }).m
  expect(saved.size).toBe(1)
  expect(JSON.stringify([...saved])).not.toContain(t)
  expect(JSON.stringify([...saved])).not.toContain(t.slice(3))
  expect(b.spend(t)).toBe(true)
  expect(b.spend(t)).toBe(false)
})
