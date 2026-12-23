import { expect, test } from 'bun:test'
import { pastaTemporaria } from '../../../packages/tipos/src/temporaria'
import { diagnostico } from './doctor'

const pasta = () => pastaTemporaria('broto-doctor-')
const falso = (rotas: Record<string, () => Response>) =>
  (async (url: string) => {
    const f = rotas[new URL(url).pathname]
    if (!f) throw new Error('sem rede')
    return f()
  }) as unknown as typeof fetch
const saude = (extra = {}) =>
  Response.json({ ok: true, app: 'broto.chat', versao: '1.0.0', publico: 'http://x', ...extra })

test('all good', async () => {
  const r = await diagnostico({
    versao: '1.0.0',
    dados: pasta(),
    servidor: 'http://x/',
    busca: falso({
      '/api/health': () => saude(),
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
    busca: falso({}),
  })
  expect(r.filter((c) => !c.ok).length).toBe(2)
})

test('bridge 404, no public and different version fail', async () => {
  const r = await diagnostico({
    versao: '2.0.0',
    dados: pasta(),
    servidor: 'http://x',
    busca: falso({
      '/api/health': () => saude({ publico: undefined }),
      '/api/mcp/bridge': () => new Response('', { status: 404 }),
    }),
  })
  const falhas = r.filter((c) => !c.ok).map((c) => c.texto)
  expect(falhas.some((t) => t.includes('publico'))).toBe(true)
  expect(falhas.some((t) => t.includes('differs'))).toBe(true)
  expect(falhas.some((t) => t.includes('404'))).toBe(true)
})
