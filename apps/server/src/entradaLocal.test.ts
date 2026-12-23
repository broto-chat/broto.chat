import { expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import { Bilhetes } from './entradaLocal'

const TOKEN = 'a'.repeat(40)
const LOCAL = { ip: '127.0.0.1' }

async function monta(extra: Record<string, string> = {}) {
  const cfg = config({
    DATA_DIR: '/tmp/broto-entrada-local',
    OLLAMA_URL: 'http://127.0.0.1:1',
    APP_TOKEN: TOKEN,
    HOST: '127.0.0.1',
    ENTRAR_NESTE_COMPUTADOR: 'ligado',
    ...extra,
  })
  const db = new Banco()
  const r = criaApp({ config: cfg, db, cifra: await criaCifra('e'.repeat(32)) })
  await r.app.request('/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'dona@x.com', nome: 'Dona', senha: 'senha-bem-longa-1' }),
  })
  const pede = (
    caminho: string,
    o: { env?: object; headers?: Record<string, string>; corpo?: unknown; metodo?: string } = {},
  ) =>
    r.app.request(
      caminho,
      {
        method: o.metodo ?? (o.corpo ? 'POST' : 'GET'),
        headers: { 'content-type': 'application/json', host: 'localhost:3000', ...o.headers },
        ...(o.corpo ? { body: JSON.stringify(o.corpo) } : {}),
      },
      o.env ?? LOCAL,
    )
  const bilhete = async (o = {}) =>
    (
      (await (
        await pede('/api/system/local-sign-in', { metodo: 'POST', headers: { 'x-broto-app': TOKEN }, ...o })
      ).json()) as { bilhete: string }
    ).bilhete
  return { ...r, db, pede, bilhete }
}

test('signs in to the computer with a ticket, opens a short session and leaves a trail', async () => {
  const { pede, bilhete, db, encerra } = await monta()
  const b = await bilhete()
  const r = await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: b } })
  expect(r.status).toBe(200)
  const cookie = r.headers.get('set-cookie') ?? ''
  expect(cookie).toContain('broto_sessao=')
  expect(cookie).toMatch(/Max-Age=28800/)
  const dono = db.pessoaMaisAntiga()
  expect(dono?.email).toBe('dona@x.com')
  const ws = db.workspacesDe(dono?.id ?? '')[0]
  const eventos = db.eventos(ws?.id ?? '')
  const e = eventos.find((x) => x.tipo === 'conta.entrada_local')
  expect(e?.atorId).toBe(dono?.id)
  expect(JSON.stringify(e)).not.toContain(b)
  // bilhete de uso único
  expect((await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: b } })).status).toBe(401)
  encerra()
})

test('off by default: everything is 404', async () => {
  const { pede, encerra } = await monta({ ENTRAR_NESTE_COMPUTADOR: 'desligado' })
  expect(
    (await pede('/api/system/local-sign-in', { metodo: 'POST', headers: { 'x-broto-app': TOKEN } })).status,
  ).toBe(404)
  expect((await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: 'x' } })).status).toBe(404)
  expect(await (await pede('/api/account/sign-in-this-computer')).json()).toEqual({ disponivel: false })
  encerra()
})

test('server open to the network or behind a proxy: denies even with the flag on', async () => {
  for (const extra of [{ HOST: '0.0.0.0' }, { TRUST_PROXY: 'true' }] as Record<string, string>[]) {
    const { pede, encerra } = await monta(extra)
    expect(
      (await pede('/api/system/local-sign-in', { metodo: 'POST', headers: { 'x-broto-app': TOKEN } })).status,
    ).toBe(404)
    encerra()
  }
})

test('origin outside loopback, proxy or outside Host: denied', async () => {
  const { pede, bilhete, encerra } = await monta()
  const b = await bilhete()
  const tenta = (o: object) => pede('/api/account/sign-in-this-computer', { corpo: { bilhete: b }, ...o })
  expect((await tenta({ env: { ip: '192.168.0.9' } })).status).toBe(404)
  expect((await tenta({ env: {} })).status).toBe(404)
  expect((await tenta({ headers: { 'x-forwarded-for': '8.8.8.8' } })).status).toBe(404)
  expect((await tenta({ headers: { host: 'meu.ts.net' } })).status).toBe(404)
  // sem o app token não se emite bilhete
  expect((await pede('/api/system/local-sign-in', { metodo: 'POST' })).status).toBe(404)
  // o bilhete continua valendo para quem veio certo
  expect((await tenta({})).status).toBe(200)
  encerra()
})

test('expired or made-up ticket: denied', async () => {
  const { pede, bilhete, encerra } = await monta()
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
  const { pede, bilhete, db, encerra } = await monta()
  const dono = db.pessoaMaisAntiga()
  db.atualizaPessoa(dono?.id ?? '', { totp: 'SEGREDO' })
  const r = await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: await bilhete() } })
  expect(r.status).toBe(200)
  const ws = db.workspacesDe(dono?.id ?? '')[0]
  const e = db.eventos(ws?.id ?? '').find((x) => x.tipo === 'conta.entrada_local')
  expect(JSON.stringify(e?.dados)).toContain('"totpPulado":true')
  encerra()
})

test('the session is no longer valid after leaving', async () => {
  const { pede, bilhete, encerra } = await monta()
  const r = await pede('/api/account/sign-in-this-computer', { corpo: { bilhete: await bilhete() } })
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const com = { cookie }
  const quem = async () =>
    ((await (await pede('/api/account', { headers: com })).json()) as { pessoa: unknown }).pessoa
  expect(await quem()).not.toBeNull()
  expect((await pede('/api/account/sign-out', { metodo: 'POST', headers: com })).status).toBe(200)
  expect(await quem()).toBeNull()
  encerra()
})

test('the ticket is stored only by hash, never by value', () => {
  const b = new Bilhetes()
  const t = b.emite()
  const guardado = (b as unknown as { m: Map<string, number> }).m
  expect(guardado.size).toBe(1)
  expect(JSON.stringify([...guardado])).not.toContain(t)
  expect(JSON.stringify([...guardado])).not.toContain(t.slice(3))
  expect(b.gasta(t)).toBe(true)
  expect(b.gasta(t)).toBe(false)
})
