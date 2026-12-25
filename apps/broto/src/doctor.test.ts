import { expect, test } from 'bun:test'
import { temporaryFolder } from '../../../packages/types/src/temporary'
import { diagnostico } from './doctor'

const folder = () => temporaryFolder('broto-doctor-')
const fake = (routes: Record<string, () => Response>) =>
  (async (url: string) => {
    const f = routes[new URL(url).pathname]
    if (!f) throw new Error('sem rede')
    return f()
  }) as unknown as typeof fetch
const health = (extra = {}) =>
  Response.json({ ok: true, app: 'broto.chat', versao: '1.0.0', publico: 'http://x', ...extra })

test('all good', async () => {
  const r = await diagnostico({
    versao: '1.0.0',
    dados: folder(),
    servidor: 'http://x/',
    busca: fake({
      '/api/health': () => health(),
      '/api/mcp/bridge': () => new Response('', { status: 401 }),
    }),
  })
  expect(r.every((c) => c.ok)).toBe(true)
})

test('server down and folder missing', async () => {
  const r = await diagnostico({
    versao: '1.0.0',
    dados: '/nao/existe/broto',
    servidor: 'http://x',
    busca: fake({}),
  })
  expect(r.filter((c) => !c.ok).length).toBe(2)
})

test('bridge 404, no public and different version fail', async () => {
  const r = await diagnostico({
    versao: '2.0.0',
    dados: folder(),
    servidor: 'http://x',
    busca: fake({
      '/api/health': () => health({ publico: undefined }),
      '/api/mcp/bridge': () => new Response('', { status: 404 }),
    }),
  })
  const failures = r.filter((c) => !c.ok).map((c) => c.texto)
  expect(failures.some((t) => t.includes('publico'))).toBe(true)
  expect(failures.some((t) => t.includes('differs'))).toBe(true)
  expect(failures.some((t) => t.includes('404'))).toBe(true)
})
