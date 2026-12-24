import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { currentPath, legacyPath, RENAMED_ROUTES } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-aliases-')
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const
const AUTHENTICATED_READ_ONLY = [
  '/api/w/:ws/codex',
  '/api/w/:ws/claude-code',
  '/api/w/:ws/github-app',
  '/api/w/:ws/ai-accounts/claude',
  '/api/w/:ws/ai-accounts/codex',
  '/api/w/:ws/quick-conversation',
  '/api/account',
  '/api/server',
  '/api/system',
  '/api/push',
  '/api/sso',
  '/api/mcp',
]
const WEBSOCKET_ROUTES = ['/api/machine/channel', '/api/machine/screen']

let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

beforeAll(async () => {
  app = createApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', CADASTRO_ABERTO: 'true' }),
    db: new Db(),
    cifra: await createCipher('a'.repeat(32)),
  })
  const r = await app.app.request('/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@x.com', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] as string
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id as string
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const concreto = (model: string, wsId: string) =>
  model
    .split('/')
    .map((s) => (s === ':ws' ? wsId : s.startsWith(':') ? 'inexistente' : s))
    .join('/')

const call = async (method: string, path: string, withCookie: boolean) => {
  const stop = new AbortController()
  const r = await app.app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', ...(withCookie ? { cookie } : {}) },
    signal: stop.signal,
    ...(method === 'GET' ? {} : { body: '{}' }),
  })
  if (r.headers.get('content-type')?.includes('text/event-stream')) {
    stop.abort()
    return { r, status: r.status, corpo: '' }
  }
  return { r, status: r.status, corpo: await r.text() }
}

describe('paths in English and aliases in Portuguese', () => {
  test('the table has no repeated path nor alias that collides with a new path', () => {
    const fresh = RENAMED_ROUTES.map(([n]) => n)
    const old = RENAMED_ROUTES.map(([, a]) => a)
    expect(new Set(fresh).size).toBe(fresh.length)
    expect(new Set(old).size).toBe(old.length)
    for (const n of fresh) expect(currentPath(concreto(n, 'w1'))).toBeNull()
    for (const [n, a] of RENAMED_ROUTES) {
      expect(currentPath(concreto(a, 'w1'))).toBe(concreto(n, 'w1'))
      expect(legacyPath(concreto(n, 'w1'))).toBe(concreto(a, 'w1'))
    }
  })

  test('the parameters stay in the same order and with the same names', () => {
    const names = (c: string) => c.split('/').filter((s) => s.startsWith(':'))
    for (const [n, a] of RENAMED_ROUTES) expect(names(n)).toEqual(names(a))
  })

  test('each new path exists on the server', () => {
    const registered = new Set(app.app.routes.map((x) => x.path))
    const missing = RENAMED_ROUTES.map(([n]) => n).filter(
      (n) => !WEBSOCKET_ROUTES.includes(n) && !registered.has(n),
    )
    expect(missing).toEqual([])
  })

  test('no old path remains registered as its own route', () => {
    const registered = new Set(app.app.routes.map((x) => x.path))
    expect(RENAMED_ROUTES.map(([, a]) => a).filter((a) => registered.has(a))).toEqual([])
  })

  describe.each(RENAMED_ROUTES.filter(([n]) => !WEBSOCKET_ROUTES.includes(n)))('%s <- %s', (fresh, old) => {
    test('no login: same status and same body on every method', async () => {
      for (const method of METHODS) {
        const a = await call(method, concreto(fresh, ws), false)
        const b = await call(method, concreto(old, ws), false)
        expect([method, b.status, b.corpo]).toEqual([method, a.status, a.corpo])
      }
    })

    test('with login: same status on each method and only the old one warns it is deprecated', async () => {
      const readOnly = AUTHENTICATED_READ_ONLY.some((p) => fresh.startsWith(p))
      for (const method of readOnly ? (['GET'] as const) : METHODS) {
        const a = await call(method, concreto(fresh, ws), true)
        const b = await call(method, concreto(old, ws), true)
        expect([method, b.status]).toEqual([method, a.status])
        expect(a.r.headers.get('deprecation')).toBeNull()
        expect(b.r.headers.get('deprecation')).toBe('true')
        expect(b.r.headers.get('link')).toContain(`rel="successor-version"`)
      }
    })
  })
})
