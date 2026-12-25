import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { demo, Motor, type Provedor } from '@broto/engine'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { inFlow } from './mcp'

const dir = temporaryFolder('broto-mcp-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
const database = new Db()
let app: ReturnType<typeof createApp>
// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const seenBridgeByThe: string[] = []
/** O que a ponte respondeu ao tentar chamar arquivos e comandos, e o token que ela usou. */
const reject: Record<string, string> = {}
let bridgeToken = ''
let withoutNative: string[] = []

/** Um "Claude Code" de mentira: usa as ferramentas do broto pela ponte MCP, como o de verdade. */
const fakeClaude: Provedor = {
  async responde(p) {
    const call = async (method: string, params: Record<string, unknown>) => {
      const r = await app.app.request(new URL(p.ponte?.url ?? '').pathname, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${p.ponte?.token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      })
      return ((await r.json()) as Json).result
    }
    const list = await call('tools/list', {})
    seenBridgeByThe.push(...list.tools.map((t: { name: string }) => t.name))
    const r = await call('tools/call', { name: 'ver_time', arguments: {} })
    seenBridgeByThe.push(r.content[0].text)
    bridgeToken = p.ponte?.token ?? ''
    withoutNative = p.ponte?.semNativas ?? []
    for (const name of ['ler_arquivo', 'escrever_arquivo', 'listar_arquivos']) {
      const x = await call('tools/call', { name: name, arguments: {} })
      reject[name] = JSON.stringify(x ?? 'erro')
    }
    return { texto: 'vi o time', chamadas: [], uso: { entrada: 1, saida: 1 } }
  },
}

beforeAll(async () => {
  const engine = new Motor({
    db: database,
    dataDir: dir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: cfg.OLLAMA_URL,
    claudeBin: 'claude',
    provedorDe: (a) => (a.provedor === 'claude-code' ? fakeClaude : demo()),
    juntaMs: 0,
    enderecoPonte: () => 'http://localhost:3000',
  })
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)), motor: engine })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

let cookie = ''
const request = async (method: string, path: string, body?: unknown) => {
  const r = await app.app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { status: r.status, dados: (await r.json().catch(() => null)) as Json }
}
const mcp = async (path: string, method: string, params: Record<string, unknown> = {}) => {
  const r = await app.app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 7, method, params }),
  })
  return { status: r.status, dados: (await r.json()) as Json }
}

describe('MCP', () => {
  let token = ''
  let ws = ''
  test('the person connector: gets in with the token, sees the team and talks to an agent', async () => {
    ws = (
      await request('POST', '/api/account/signup', { nome: 'Rita', email: 'rita@m.com', senha: '12345678' })
    ).dados.workspaces[0].id
    token = (await request('POST', '/api/account/tokens', { nome: 'Claude' })).dados.token
    expect((await mcp('/api/mcp/person/brt_falso', 'initialize')).status).toBe(401)
    const ini = await mcp(`/api/mcp/person/${token}`, 'initialize', { protocolVersion: '2025-06-18' })
    expect(ini.dados.result.serverInfo.name).toBe('broto.chat')
    const names = (await mcp(`/api/mcp/person/${token}`, 'tools/list')).dados.result.tools.map(
      (t: { name: string }) => t.name,
    )
    expect(names).toContain('conversar')
    const time = await mcp(`/api/mcp/person/${token}`, 'tools/call', { name: 'ver_time', arguments: {} })
    expect(time.dados.result.content[0].text).toContain('Seiva')
    const conversation = await mcp(`/api/mcp/person/${token}`, 'tools/call', {
      name: 'conversar',
      arguments: { agente: 'Seiva', mensagem: 'oi', esperar_segundos: 20 },
    })
    expect(conversation.dados.result.isError).toBe(false)
    expect(conversation.dados.result.content[0].text).toContain('Seiva:')
  }, 30_000)

  test('the bridge: an agent Claude Code uses the broto tools; files are its own plus reading documents, commands are broto', async () => {
    const seiva = (await request('GET', `/api/w/${ws}`)).dados.agentes[0]
    await request('PATCH', `/api/w/${ws}/agents/${seiva.id}`, { provedor: 'claude-code', modelo: 'default' })
    await mcp(`/api/mcp/person/${token}`, 'tools/call', {
      name: 'conversar',
      arguments: { agente: 'Seiva', mensagem: 'como está o time?', esperar_segundos: 20 },
    })
    expect(seenBridgeByThe).toContain('ver_time')
    expect(seenBridgeByThe).toContain('criar_agente')
    expect(seenBridgeByThe).toContain('ler_arquivo')
    for (const name of ['escrever_arquivo', 'listar_arquivos']) expect(seenBridgeByThe).not.toContain(name)
    // o terminal do Claude Code fica desligado: comandos vão pelo rodar_comando do broto (ADR 0085)
    expect(withoutNative).toContain('Bash')
    expect(withoutNative).not.toContain('Read')
    // chamar direto também é negado: a ponte não responde como se a ferramenta existisse
    for (const name of ['escrever_arquivo', 'listar_arquivos']) expect(reject[name]).toBe('"erro"')
    // token inventado ou de outro formato nunca abre a ponte
    for (const t of ['x', 'brt_falso', bridgeToken.slice(0, -1)]) {
      const r = await app.app.request('/api/mcp/bridge', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      })
      expect(r.status).toBe(401)
    }
    expect(seenBridgeByThe.some((t) => t.includes('Agents'))).toBe(true)
    // acabou a execução: o token da ponte não vale mais
    const after = await mcp('/api/mcp/bridge', 'tools/list')
    expect(after.status).toBe(401)
    // e o token que a execução usou também não vale mais
    expect(bridgeToken.length).toBeGreaterThan(20)
    const old = await app.app.request('/api/mcp/bridge', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${bridgeToken}` },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'ver_time', arguments: {} },
      }),
    })
    expect(old.status).toBe(401)
  }, 30_000)
})

test('whoever looks for OAuth gets a JSON 404 (the connector has no OAuth)', async () => {
  const r = await app.app.request('/.well-known/oauth-protected-resource')
  expect(r.status).toBe(404)
})

describe('streaming MCP', () => {
  test('the header goes out right away, pings keep the connection alive and the reply arrives as a message', async () => {
    let drop: (v: unknown) => void = () => {}
    const response = new Promise((r) => {
      drop = r
    })
    const r = inFlow(() => response, undefined, 10)
    expect(r.headers.get('content-type')).toBe('text/event-stream')
    const reader = (r.body as ReadableStream<Uint8Array>).getReader()
    const dec = new TextDecoder()
    let read = ''
    while (!read.includes(': ping')) read += dec.decode((await reader.read()).value)
    drop({ jsonrpc: '2.0', id: 7, result: { ok: true } })
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      read += dec.decode(value)
    }
    expect(read.startsWith(': aberto')).toBe(true)
    const data = read.split('\n').find((l) => l.startsWith('data: '))
    expect(JSON.parse(data?.slice(6) ?? '{}')).toEqual({ jsonrpc: '2.0', id: 7, result: { ok: true } })
  })

  test('if the reply fails, the error goes with a fixed message, without the exception text', async () => {
    const r = inFlow(() => Promise.reject(new Error('senha-do-banco-123')), undefined, 1000)
    const text = await new Response(r.body).text()
    expect(text).not.toContain('senha-do-banco-123')
    expect(text).toContain('internal error while replying')
  })
})
