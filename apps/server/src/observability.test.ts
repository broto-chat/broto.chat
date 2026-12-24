import { expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { createApp } from './app'
import { createCipher } from './cipher'
import { createLog, safePath } from './observability'

const PERSONAL_TOKEN = `brt_${'A1b2C3d4'.repeat(5)}`
const METRICAS = 'm'.repeat(40)

async function boot(extra: Record<string, string> = {}) {
  const lines: string[] = []
  const cfg = config({ OLLAMA_URL: 'http://127.0.0.1:1', ...extra })
  const log = createLog('debug', 'json', (l) => lines.push(l))
  const r = createApp({ config: cfg, db: new Db(), cifra: await createCipher('z'.repeat(32)), log })
  return { ...r, linhas: lines }
}

test('brt_ token, Bearer and sensitive fields do not show in the log', async () => {
  const { app, encerra, linhas } = await boot()
  await app.request('/api/trigger/segredo-do-gatilho-123456', {
    method: 'POST',
    headers: { authorization: `Bearer ${PERSONAL_TOKEN}` },
  })
  await app.request(`/api/mcp/${PERSONAL_TOKEN}?token=${PERSONAL_TOKEN}`)
  const log = createLog('debug', 'json', (l) => linhas.push(l))
  log.info(`falhou com ${PERSONAL_TOKEN}`, {
    senha: 'hunter2',
    aninhado: { api_key: 'x', texto: `Bearer ${PERSONAL_TOKEN}` },
  })
  encerra()
  const everything = linhas.join('\n')
  expect(linhas.length).toBeGreaterThan(2)
  expect(everything).not.toContain(PERSONAL_TOKEN)
  expect(everything).not.toContain('A1b2C3d4')
  expect(everything).not.toContain('hunter2')
  expect(everything).not.toContain('segredo-do-gatilho')
  const lastOne = JSON.parse(linhas.at(-1) ?? '{}')
  expect(lastOne.nivel).toBe('info')
  expect(lastOne.senha).toBe('[oculto]')
})

test('each request has an id and a log line with a level', async () => {
  const { app, encerra, linhas } = await boot()
  const r = await app.request('/api/nada-aqui')
  encerra()
  const id = r.headers.get('x-request-id')
  expect(id).toBeTruthy()
  const l = JSON.parse(linhas[0] ?? '{}')
  expect(l).toMatchObject({ nivel: 'warn', msg: 'pedido', id, status: 404 })
})

test('metrics: closed without a configured token, without the right token, open with the right one', async () => {
  const closed = await boot()
  expect(
    (await closed.app.request('/api/metrics', { headers: { authorization: `Bearer ${METRICAS}` } })).status,
  ).toBe(401)
  closed.encerra()

  const { app, encerra } = await boot({ METRICAS_TOKEN: METRICAS })
  expect((await app.request('/api/metrics')).status).toBe(401)
  // token com caractere fora do ASCII: 401, nunca 500
  expect(
    (
      await app.request('/api/metrics', {
        headers: { authorization: `Bearer ${'é'.repeat(METRICAS.length)}` },
      })
    ).status,
  ).toBe(401)
  expect(
    (await app.request('/api/metrics', { headers: { authorization: `Bearer ${'x'.repeat(40)}` } })).status,
  ).toBe(401)
  await app.request('/api/health')
  const r = await app.request('/api/metrics', { headers: { authorization: `Bearer ${METRICAS}` } })
  encerra()
  expect(r.status).toBe(200)
  const t = await r.text()
  expect(t).toContain('broto_pedidos_total{metodo="GET",rota="/api/health",status="2xx"} 1')
  expect(t).toContain('broto_ativo_segundos')
})

test('minimum level filters what does not matter', () => {
  const l: string[] = []
  const log = createLog('warn', 'texto', (x) => l.push(x))
  log.info('a')
  log.warn('b', { k: 1 })
  expect(l).toHaveLength(1)
  expect(l[0]).toContain('WARN b k=1')
})

test('safePath hides the person connector token, even without the brt_ prefix', () => {
  expect(safePath('/api/mcp/person/abc123semprefixo')).toBe('/api/mcp/person/[oculto]')
  expect(safePath('/api/mcp/outroToken')).toBe('/api/mcp/[oculto]')
  expect(safePath('/api/trigger/xyz789')).toBe('/api/trigger/[oculto]')
  expect(safePath('/api/invite/xyz789')).toBe('/api/invite/[oculto]')
  expect(safePath('/api/mcp/person')).toBe('/api/mcp/person')
})

test('text log escapes line breaks', () => {
  const l: string[] = []
  const log = createLog('info', 'texto', (x) => l.push(x))
  log.info('a\nWARN forjada', { k: 'x\r\ny' })
  expect(l).toHaveLength(1)
  expect(l[0]).not.toMatch(/[\r\n]/)
  expect(l[0]).toContain('a\\nWARN forjada k=x\\r\\ny')
})
