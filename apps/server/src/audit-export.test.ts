import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { auditPeriod, hiddenSecrets, sendAudit } from './audit-export'
import { createCipher } from './cipher'

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste
type Json = any
const dir = temporaryFolder('broto-audexp-')
const calls: { url: string; corpo: string }[] = []
let failure = false
const fake = (async (url: string, init: RequestInit) => {
  calls.push({ url, corpo: String(init.body) })
  if (failure) throw new Error('sem rede')
  return new Response('ok')
}) as unknown as typeof fetch
const database = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

const call = async (method: string, path: string, body?: unknown) => {
  const r = await app.app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { r, texto: await r.text() }
}

beforeAll(async () => {
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    PUBLIC_URL: 'http://broto.test',
    AUDITORIA_WEBHOOK_URL: 'http://webhook.test/audit',
  })
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)), fetch: fake })
  const c = await call('POST', '/api/account/signup', {
    nome: 'Rita',
    email: 'rita@acme.com',
    senha: '12345678',
  })
  ws = JSON.parse(c.texto).workspaces[0].id
  database.register({
    workspaceId: ws,
    tipo: 'teste.coisa',
    atorTipo: 'system',
    atorId: null,
    resumo: 'algo',
    dados: { nome: 'x', token: 'brt_abc', aninhado: { senha: 'hunter2', ok: 1 } },
  })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

describe('export audit', () => {
  test('returns JSON Lines without secrets', async () => {
    const { r, texto } = await call('GET', `/api/w/${ws}/audit/export`)
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toContain('application/x-ndjson')
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(r.headers.get('cache-control')).toBe('no-store')
    const lines = texto
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l))
    const e = lines.find((l) => l.tipo === 'teste.coisa')
    expect(e.dados.nome).toBe('x')
    expect(e.dados.token).toBe('[oculto]')
    expect(e.dados.aninhado).toEqual({ senha: '[oculto]', ok: 1 })
    expect(texto).not.toContain('hunter2')
    expect(texto).not.toContain('brt_abc')
  })

  test('invalid period gives 400; empty period gives an empty body', async () => {
    expect((await call('GET', `/api/w/${ws}/audit/export?desde=lixo`)).r.status).toBe(400)
    expect((await call('GET', `/api/w/${ws}/audit/export?desde=2026-12-31&ate=2026-12-01`)).r.status).toBe(
      400,
    )
    const empty = await call('GET', `/api/w/${ws}/audit/export?desde=2000-01-01&ate=2000-01-02`)
    expect(empty.r.status).toBe(200)
    expect(empty.texto).toBe('')
  })

  test('without a session it does not export', async () => {
    const r = await app.app.request(`/api/w/${ws}/audit/export`)
    expect(r.status).toBeGreaterThanOrEqual(401)
  })

  test('webhook sends the events and handles failure', async () => {
    const ok = await call('POST', `/api/w/${ws}/audit/export/webhook`)
    expect(ok.r.status).toBe(200)
    expect(calls.at(-1)?.url).toBe('http://webhook.test/audit')
    expect(calls.at(-1)?.corpo).not.toContain('hunter2')
    const list = await call('GET', `/api/w/${ws}/audit?limite=50`)
    expect(JSON.parse(list.texto).some((e: { tipo: string }) => e.tipo === 'auditoria.exportada')).toBe(true)
    failure = true
    const bad = await call('POST', `/api/w/${ws}/audit/export/webhook`)
    expect(bad.r.status).toBe(502)
  })
})

describe('helpers', () => {
  test('hiddenSecrets and periodo', () => {
    expect(hiddenSecrets({ a: [{ apiKey: 'x', b: 1 }] })).toEqual({ a: [{ apiKey: '[oculto]', b: 1 }] })
    expect(auditPeriod('1000', '2000')).toEqual({ desde: 1000, ate: 2000 })
    expect(typeof auditPeriod('x')).toBe('string')
  })

  test('data too deep goes out whole as hidden', () => {
    let merged: unknown = { segredo: 'x' }
    for (let i = 0; i < 10; i++) merged = { n: merged }
    expect(JSON.stringify(hiddenSecrets(merged))).not.toContain('"x"')
  })

  test('the webhook does not follow redirects and a failure becomes a result, never an exception', async () => {
    let request: RequestInit | undefined
    const redirect = (async (_url: string, init?: RequestInit) => {
      request = init
      return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } })
    }) as unknown as typeof fetch
    const rejected = await sendAudit('http://webhook.test/a', [], redirect)
    expect(rejected.ok).toBe(false)
    expect(rejected.ok ? '' : rejected.erro.message).toBe('The webhook answered 302.')
    expect(request?.redirect).toBe('manual')
    expect(request?.signal).toBeInstanceOf(AbortSignal)
    const stop = (async () => {
      throw new Error('rede')
    }) as unknown as typeof fetch
    const withoutNetwork = await sendAudit('http://webhook.test/a', [], stop)
    expect(withoutNetwork.ok ? '' : withoutNetwork.erro.message).toBe('Could not reach the webhook.')
  })
})
