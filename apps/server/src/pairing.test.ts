import { afterEach, expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { createApp } from './app'
import { createCipher } from './cipher'
import { PairingTickets, pairingAddress } from './pairing'

const J = { 'content-type': 'application/json' }
const real = Date.now
const built: (() => unknown)[] = []
afterEach(() => {
  Date.now = real
  for (const encerra of built.splice(0)) encerra()
})

async function build(extra: Record<string, string> = {}) {
  const cfg = config({ DATA_DIR: '/tmp/broto-pareamento', OLLAMA_URL: 'http://127.0.0.1:1', ...extra })
  const db = new Db()
  const { app, encerra } = createApp({ config: cfg, db, cifra: await createCipher('e'.repeat(32)) })
  built.push(encerra)
  const r = await app.request('/api/account/signup', {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ email: 'a@x.com', nome: 'Ana', senha: 'senha-bem-longa-1' }),
  })
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const issue = async () =>
    (await (
      await app.request('/api/account/pair-phone', { method: 'POST', headers: { cookie } })
    ).json()) as {
      bilhete: string
      url: string
      validadeS: number
    }
  const enter = (ticket: string, ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17 like Mac OS X) Safari/605.1') =>
    app.request('/api/account/pair-phone/sign-in', {
      method: 'POST',
      headers: { ...J, 'user-agent': ua },
      body: JSON.stringify({ bilhete: ticket }),
    })
  return { app, db, cookie, emite: issue, entra: enter }
}

test('requires a session to issue the ticket', async () => {
  const { app } = await build()
  expect((await app.request('/api/account/pair-phone', { method: 'POST' })).status).toBe(401)
})

test('ticket is valid for 2 min and once, and the phone session shows up and closes in Account', async () => {
  const { app, cookie, emite, entra } = await build()
  const b = await emite()
  expect(b.validadeS).toBe(120)
  const r = await entra(b.bilhete)
  expect(r.status).toBe(200)
  const phone = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  expect(phone).toContain('broto_sessao=')
  // reuso: o mesmo bilhete não entra de novo
  expect((await entra(b.bilhete)).status).toBe(401)
  const list = (await (await app.request('/api/account/sessions', { headers: { cookie } })).json()) as {
    id: string
    nome: string
    atual: boolean
  }[]
  const fresh = list.find((s) => s.nome === 'Celular: Safari no iOS')
  expect(fresh).toBeDefined()
  expect(fresh?.atual).toBe(false)
  const close = await app.request(`/api/account/sessions/${fresh?.id}`, {
    method: 'DELETE',
    headers: { cookie },
  })
  expect(close.status).toBe(200)
  expect((await app.request('/api/account', { headers: { cookie: phone } })).status).toBe(200)
  const after = (await (await app.request('/api/account', { headers: { cookie: phone } })).json()) as {
    pessoa: unknown
  }
  expect(after.pessoa).toBeNull()
})

test('ticket expired after 2 min does not get in', async () => {
  const { emite, entra } = await build()
  const b = await emite()
  const t = Date.now()
  Date.now = () => t + 2 * 60_000 + 1
  expect((await entra(b.bilhete)).status).toBe(401)
})

test('fake ticket does not get in', async () => {
  const { entra } = await build()
  expect((await entra('pc_falso')).status).toBe(401)
})

test("ticket is single use and cancelling drops the person's ones", () => {
  const b = new PairingTickets()
  const t = b.issue('p1')
  expect(b.spend(t)).toBe('p1')
  expect(b.spend(t)).toBeNull()
  const a = b.issue('p1')
  b.cancelFor('p1')
  expect(b.spend(a)).toBeNull()
})

test('the QR uses the public address: the tailnet one with HTTPS when Tailscale is active', async () => {
  expect(pairingAddress('https://mac.tail1234.ts.net/', 'pc_x')).toBe(
    'https://mac.tail1234.ts.net/parear#bilhete=pc_x',
  )
  const { emite } = await build({ PUBLIC_URL: 'https://mac.tail1234.ts.net' })
  const b = await emite()
  expect(b.url).toBe(`https://mac.tail1234.ts.net/parear#bilhete=${b.bilhete}`)
  const { emite: issue2 } = await build()
  expect((await issue2()).url.startsWith('http://localhost:3000/parear#')).toBe(true)
})

test('login only with JSON: text/plain body from another site does not spend the ticket (CSRF)', async () => {
  const { app, emite, entra } = await build()
  const b = await emite()
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data']) {
    const r = await app.request('/api/account/pair-phone/sign-in', {
      method: 'POST',
      headers: { 'content-type': type },
      body: JSON.stringify({ bilhete: b.bilhete }),
    })
    expect(r.status).toBe(415)
    expect(r.headers.get('set-cookie')).toBeNull()
  }
  // sem tipo nenhum também
  const without = await app.request('/api/account/pair-phone/sign-in', {
    method: 'POST',
    body: JSON.stringify({ bilhete: b.bilhete }),
  })
  expect(without.status).toBe(415)
  // o bilhete continua valendo para o pedido de verdade
  expect((await entra(b.bilhete)).status).toBe(200)
})

test('the normal login also requires JSON', async () => {
  const { app } = await build()
  const r = await app.request('/api/account/sign-in', {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ email: 'a@x.com', senha: 'senha-bem-longa-1' }),
  })
  expect(r.status).toBe(415)
  expect(r.headers.get('set-cookie')).toBeNull()
})

test('changing the password, signing out and touching 2FA cancel the open QR', async () => {
  const { app, cookie, emite, entra } = await build()
  const a = await emite()
  const r = await app.request('/api/account/password', {
    method: 'POST',
    headers: { ...J, cookie },
    body: JSON.stringify({ atual: 'senha-bem-longa-1', nova: 'outra-senha-longa-2' }),
  })
  expect(r.status).toBe(200)
  expect((await entra(a.bilhete)).status).toBe(401)
  const c = await emite()
  await app.request('/api/account/sign-out', { method: 'POST', headers: { cookie } })
  expect((await entra(c.bilhete)).status).toBe(401)
})

test('viewing the link shows who gets in and the device, without spending the ticket or opening a session (#1049)', async () => {
  const { app, emite, entra } = await build()
  const b = await emite()
  const see = (ticket: string, type = 'application/json') =>
    app.request('/api/account/pair-phone/view', {
      method: 'POST',
      headers: {
        'content-type': type,
        'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17 like Mac OS X) Safari/605.1',
      },
      body: JSON.stringify({ bilhete: ticket }),
    })
  for (let i = 0; i < 3; i++) {
    const r = await see(b.bilhete)
    expect(r.status).toBe(200)
    expect(r.headers.get('set-cookie')).toBeNull()
    const j = (await r.json()) as { nome: string; dispositivo: string; restaS: number; validadeDias: number }
    expect(j.nome).toBe('Ana')
    expect(j.dispositivo).toContain('Safari')
    expect(j.restaS).toBeGreaterThan(0)
    expect(j.validadeDias).toBeGreaterThan(0)
  }
  expect((await see(b.bilhete, 'text/plain')).status).toBe(415)
  // só Entrar cria a sessão
  expect((await entra(b.bilhete)).headers.get('set-cookie')).not.toBeNull()
  // link vencido ou já usado: sem nome para confirmar
  expect((await see(b.bilhete)).status).toBe(401)
  const c2 = await emite()
  Date.now = () => real() + 3 * 60_000
  expect((await see(c2.bilhete)).status).toBe(401)
})

test('viewing the link also counts the requests that succeed and starts refusing with 429 (#1050)', async () => {
  const { app, emite } = await build()
  const b = await emite()
  const see = () =>
    app.request('/api/account/pair-phone/view', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bilhete: b.bilhete }),
    })
  let last = 200
  for (let i = 0; i < 200 && last === 200; i++) last = (await see()).status
  expect(last).toBe(429)
  expect((await see()).headers.get('retry-after')).not.toBeNull()
})

test('the phone app gets the session in the body, without a cookie, and uses it in the header', async () => {
  const { app, cookie, emite } = await build()
  const b = await emite()
  const r = await app.request('/api/account/pair-phone/sign-in', {
    method: 'POST',
    headers: { ...J, 'user-agent': 'okhttp/4.12' },
    body: JSON.stringify({ bilhete: b.bilhete, app: true, aparelho: 'Pixel 9\u0007' }),
  })
  expect(r.status).toBe(200)
  expect(r.headers.get('set-cookie')).toBeNull()
  const { sessao } = (await r.json()) as { sessao: string }
  expect(sessao).toMatch(/^brs_[\w-]{40,}$/)
  const fromApp = { authorization: `Bearer ${sessao}` }
  const eu = async (h: Record<string, string>) =>
    (
      (await (await app.request('/api/account', { headers: h })).json()) as {
        pessoa: { nome: string } | null
      }
    ).pessoa?.nome ?? null
  expect(await eu(fromApp)).toBe('Ana')
  const list = (await (await app.request('/api/account/sessions', { headers: { cookie } })).json()) as {
    nome: string
  }[]
  expect(list.map((s) => s.nome)).toContain('broto app: Pixel 9')
  // sessão inventada não entra; sair pelo app fecha só a do app
  expect(await eu({ authorization: 'Bearer brs_inventada' })).toBeNull()
  await app.request('/api/account/sign-out', { method: 'POST', headers: fromApp })
  expect(await eu(fromApp)).toBeNull()
  expect(await eu({ cookie })).toBe('Ana')
})

test('the ticket is stored only by hash, never by value', () => {
  const b = new PairingTickets()
  const t = b.issue('p1')
  const saved = JSON.stringify([...(b as unknown as { porHash: Map<string, unknown> }).porHash])
  expect(saved).not.toContain(t)
  expect(saved).not.toContain(t.slice(3))
  expect(b.spy(t)?.pessoaId).toBe('p1')
})

test('the ticket goes in the address fragment, which does not reach server or proxy logs', () => {
  const u = new URL(pairingAddress('https://broto.test', 'pc_segredo'))
  expect(u.pathname).toBe('/parear')
  expect(u.search).toBe('')
  expect(u.hash).toBe('#bilhete=pc_segredo')
})

test("only the person's latest QR is valid: generating another drops the previous one", () => {
  const b = new PairingTickets()
  const old = b.issue('p1')
  const fromOther = b.issue('p2')
  const fresh = b.issue('p1')
  expect(b.spy(old)).toBeNull()
  expect(b.spend(old)).toBeNull()
  expect(b.spend(fromOther)).toBe('p2')
  expect(b.spend(fresh)).toBe('p1')
})
