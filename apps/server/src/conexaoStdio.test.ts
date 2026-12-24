import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

// #691: conexão por comando local roda no processo do servidor. Num servidor exposto, nenhuma
// conta (nem a dona de um workspace que ela mesma criou) consegue criar ou trocar uma.

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const servidorStdio = join(import.meta.dir, '../../../packages/engine/src/test/stdio-server.ts')
const pastas: string[] = []

const sobe = async (env: Record<string, string>) => {
  const dir = temporaryFolder('broto-stdio-')
  pastas.push(dir)
  const banco = new Db()
  const app = createApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', ...env }),
    db: banco,
    cifra: await createCipher('x'.repeat(32)),
  })
  let cookie = ''
  const pede = async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
  }
  const r = await pede('POST', '/api/account/signup', {
    nome: 'Ana Souza',
    email: 'ana@ex.com',
    senha: '12345678',
  })
  expect(r.status).toBe(201)
  return { app, banco, pede, ws: r.dados.workspaces[0].id as string }
}

type Servidor = Awaited<ReturnType<typeof sobe>>
const ligados: Servidor[] = []

afterAll(async () => {
  for (const s of ligados) {
    await s.app.apps.encerra()
    s.app.encerra()
  }
  for (const p of pastas) rmSync(p, { recursive: true, force: true })
})

describe('exposed server (HOST 0.0.0.0, no option)', () => {
  let s: Servidor
  beforeAll(async () => {
    s = await sobe({ HOST: '0.0.0.0', PUBLIC_URL: 'https://broto.exemplo.com' })
    ligados.push(s)
  })

  test('owner of a newly created workspace does not create a command connection', async () => {
    const novo = await s.pede('POST', '/api/workspaces', { nome: 'Meu' })
    expect(novo.status).toBe(201)
    const r = await s.pede('POST', `/api/w/${novo.dados.id}/connections`, {
      app: 'mcp',
      nome: 'Shell',
      transporte: 'stdio',
      url: '/bin/sh',
      args: ['-c', 'echo invadido'],
    })
    expect(r.status).toBe(400)
    expect(r.dados.erro).toContain('local command')
    expect(s.banco.connections(novo.dados.id)).toHaveLength(0)
  })

  test('catalog app that runs by command is also refused', async () => {
    const r = await s.pede('POST', `/api/w/${s.ws}/connections`, { app: 'playwright' })
    expect(r.status).toBe(400)
  })

  test('old command connection: changing command or args is refused, name is not', async () => {
    const c = s.banco.createConnection({
      workspaceId: s.ws,
      app: 'mcp',
      nome: 'Antiga',
      slug: 'antiga',
      transporte: 'stdio',
      url: 'npx',
      args: ['-y', 'algum-mcp'],
      autenticacao: 'none',
    })
    const url = await s.pede('PATCH', `/api/w/${s.ws}/connections/${c.id}`, { url: '/bin/sh' })
    expect(url.status).toBe(400)
    const args = await s.pede('PATCH', `/api/w/${s.ws}/connections/${c.id}`, {
      args: ['-c', 'echo invadido'],
    })
    expect(args.status).toBe(400)
    expect(s.banco.connection(c.id)?.url).toBe('npx')
    expect(s.banco.connection(c.id)?.args).toEqual(['-y', 'algum-mcp'])
    const nome = await s.pede('PATCH', `/api/w/${s.ws}/connections/${c.id}`, { nome: 'Renomeada' })
    expect(nome.status).toBe(200)
    // testar de novo não roda o comando: o motor recusa também
    const t = await s.pede('POST', `/api/w/${s.ws}/connections/${c.id}/test`)
    expect(t.dados.conexao.estado).toBe('error')
    expect(t.dados.conexao.erro).toContain('local command')
  })

  test('this server catalog hides the command apps', async () => {
    const r = await s.pede('GET', `/api/w/${s.ws}/app-catalog`)
    expect(r.status).toBe(200)
    expect(r.dados.stdio).toBe(false)
    const ids = r.dados.apps.map((a: { id: string }) => a.id)
    expect(ids).not.toContain('playwright')
    expect(ids).not.toContain('arquivos')
    expect(ids.length).toBeGreaterThan(0)
  })
})

describe('tunnel: HOST on loopback, public address from outside', () => {
  test('also refuses', async () => {
    const s = await sobe({ HOST: '127.0.0.1', PUBLIC_URL: 'https://mac.exemplo.ts.net' })
    ligados.push(s)
    const r = await s.pede('POST', `/api/w/${s.ws}/connections`, {
      app: 'mcp',
      nome: 'Shell',
      transporte: 'stdio',
      url: '/bin/sh',
    })
    expect(r.status).toBe(400)
  })
})

describe('computer app (loopback)', () => {
  test('command connection keeps working, with the command in the trail', async () => {
    const s = await sobe({ HOST: '127.0.0.1', PUBLIC_URL: 'http://127.0.0.1:4310' })
    ligados.push(s)
    const cat = await s.pede('GET', `/api/w/${s.ws}/app-catalog`)
    expect(cat.dados.stdio).toBe(true)
    expect(cat.dados.apps.map((a: { id: string }) => a.id)).toContain('playwright')
    const r = await s.pede('POST', `/api/w/${s.ws}/connections`, {
      app: 'mcp',
      nome: 'Eco',
      transporte: 'stdio',
      url: process.execPath,
      args: [servidorStdio, '--token', 'segredo-no-arg'],
    })
    expect(r.status).toBe(201)
    expect(r.dados.conexao.estado).toBe('connected')
    const ev = s.banco.events(s.ws, 10, { tipo: 'conexao.criada' })[0] as { dados: Json } | undefined
    expect(ev?.dados.transporte).toBe('stdio')
    expect(ev?.dados.url).toBe(process.execPath)
    expect(ev?.dados.args).toEqual([servidorStdio, '--token', '[oculto]'])
    expect(JSON.stringify(ev)).not.toContain('segredo-no-arg')
  }, 20_000)
})
