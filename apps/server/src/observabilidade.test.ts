import { expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import { caminhoSeguro, criaLog } from './observabilidade'

const TOKEN_PESSOAL = `brt_${'A1b2C3d4'.repeat(5)}`
const METRICAS = 'm'.repeat(40)

async function sobe(extra: Record<string, string> = {}) {
  const linhas: string[] = []
  const cfg = config({ OLLAMA_URL: 'http://127.0.0.1:1', ...extra })
  const log = criaLog('debug', 'json', (l) => linhas.push(l))
  const r = criaApp({ config: cfg, db: new Banco(), cifra: await criaCifra('z'.repeat(32)), log })
  return { ...r, linhas }
}

test('brt_ token, Bearer and sensitive fields do not show in the log', async () => {
  const { app, encerra, linhas } = await sobe()
  await app.request('/api/trigger/segredo-do-gatilho-123456', {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN_PESSOAL}` },
  })
  await app.request(`/api/mcp/${TOKEN_PESSOAL}?token=${TOKEN_PESSOAL}`)
  const log = criaLog('debug', 'json', (l) => linhas.push(l))
  log.info(`falhou com ${TOKEN_PESSOAL}`, {
    senha: 'hunter2',
    aninhado: { api_key: 'x', texto: `Bearer ${TOKEN_PESSOAL}` },
  })
  encerra()
  const tudo = linhas.join('\n')
  expect(linhas.length).toBeGreaterThan(2)
  expect(tudo).not.toContain(TOKEN_PESSOAL)
  expect(tudo).not.toContain('A1b2C3d4')
  expect(tudo).not.toContain('hunter2')
  expect(tudo).not.toContain('segredo-do-gatilho')
  const ultima = JSON.parse(linhas.at(-1) ?? '{}')
  expect(ultima.nivel).toBe('info')
  expect(ultima.senha).toBe('[oculto]')
})

test('each request has an id and a log line with a level', async () => {
  const { app, encerra, linhas } = await sobe()
  const r = await app.request('/api/nada-aqui')
  encerra()
  const id = r.headers.get('x-request-id')
  expect(id).toBeTruthy()
  const l = JSON.parse(linhas[0] ?? '{}')
  expect(l).toMatchObject({ nivel: 'warn', msg: 'pedido', id, status: 404 })
})

test('metrics: closed without a configured token, without the right token, open with the right one', async () => {
  const fechado = await sobe()
  expect(
    (await fechado.app.request('/api/metrics', { headers: { authorization: `Bearer ${METRICAS}` } })).status,
  ).toBe(401)
  fechado.encerra()

  const { app, encerra } = await sobe({ METRICAS_TOKEN: METRICAS })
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
  const log = criaLog('warn', 'texto', (x) => l.push(x))
  log.info('a')
  log.warn('b', { k: 1 })
  expect(l).toHaveLength(1)
  expect(l[0]).toContain('WARN b k=1')
})

test('caminhoSeguro hides the person connector token, even without the brt_ prefix', () => {
  expect(caminhoSeguro('/api/mcp/person/abc123semprefixo')).toBe('/api/mcp/person/[oculto]')
  expect(caminhoSeguro('/api/mcp/outroToken')).toBe('/api/mcp/[oculto]')
  expect(caminhoSeguro('/api/trigger/xyz789')).toBe('/api/trigger/[oculto]')
  expect(caminhoSeguro('/api/invite/xyz789')).toBe('/api/invite/[oculto]')
  expect(caminhoSeguro('/api/mcp/person')).toBe('/api/mcp/person')
})

test('text log escapes line breaks', () => {
  const l: string[] = []
  const log = criaLog('info', 'texto', (x) => l.push(x))
  log.info('a\nWARN forjada', { k: 'x\r\ny' })
  expect(l).toHaveLength(1)
  expect(l[0]).not.toMatch(/[\r\n]/)
  expect(l[0]).toContain('a\\nWARN forjada k=x\\r\\ny')
})
