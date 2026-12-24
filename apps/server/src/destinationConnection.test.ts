import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

// #678: o token colado para um endereço não segue para outro endereço da mesma conexão.

const dir = temporaryFolder('broto-conexao-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  CONEXOES_STDIO: 'ligado',
  CONEXOES_REDE_INTERNA: '127.0.0.1',
})
const database = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

/** Servidor falso local: guarda o Authorization de cada pedido e responde erro. */
const fake = () => {
  const seen: string[] = []
  const s = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (r) => {
      seen.push(r.headers.get('authorization') ?? '')
      return new Response('no', { status: 500 })
    },
  })
  return { url: `http://127.0.0.1:${s.port}/mcp`, vistos: seen, para: () => s.stop(true) }
}
const a = fake()
const b = fake()

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const request = async (
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; dados: Json }> => {
  const r = await app.app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  const type = r.headers.get('content-type') ?? ''
  return { status: r.status, dados: type.includes('json') ? await r.json() : await r.text() }
}

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('x'.repeat(32)) })
  const r = await request('POST', '/api/account/signup', {
    nome: 'Ana Souza',
    email: 'ana@ex.com',
    senha: '12345678',
  })
  ws = r.dados.workspaces[0].id
})
afterAll(async () => {
  await app.apps.encerra()
  app.encerra()
  a.para()
  b.para()
  rmSync(dir, { recursive: true, force: true })
})

const createWithToken = async () => {
  const r = await request('POST', `/api/w/${ws}/connections`, {
    app: 'mcp',
    nome: 'Falso',
    url: a.url,
    autenticacao: 'token',
    token: 'segredo-do-dono',
  })
  expect(r.status).toBe(201)
  return r.dados.conexao.id as string
}

describe('changing the address of a connection (#678)', () => {
  test('another origin without a new token: the old token goes away and does not reach the new destination', async () => {
    const id = await createWithToken()
    expect(a.vistos.some((h) => h.includes('segredo-do-dono'))).toBe(true)
    expect(database.secret(ws, `conexao:${id}:token`)).not.toBeNull()

    const r = await request('PATCH', `/api/w/${ws}/connections/${id}`, { url: b.url })
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('needs-login')
    expect(b.vistos.some((h) => h.includes('segredo-do-dono'))).toBe(false)
    expect(database.secret(ws, `conexao:${id}:token`)).toBeNull()

    // testar depois também não manda nada antigo
    await request('POST', `/api/w/${ws}/connections/${id}/test`)
    expect(b.vistos.some((h) => h.includes('segredo-do-dono'))).toBe(false)

    const m = database.changes(ws, { alvoId: id, alvoTipo: 'conexao' })[0]
    expect(m?.antes).toEqual({ url: a.url })
    expect(m?.depois).toEqual({ url: b.url, credenciais: 'apagadas' })
  }, 20_000)

  test('another origin with a new token: the new token goes', async () => {
    const id = await createWithToken()
    b.vistos.length = 0
    const r = await request('PATCH', `/api/w/${ws}/connections/${id}`, { url: b.url, token: 'token-novo' })
    expect(r.status).toBe(200)
    expect(b.vistos.some((h) => h.includes('token-novo'))).toBe(true)
    expect(b.vistos.some((h) => h.includes('segredo-do-dono'))).toBe(false)
  }, 20_000)

  test('same origin, another path: the token stays', async () => {
    const id = await createWithToken()
    await request('PATCH', `/api/w/${ws}/connections/${id}`, { url: `${a.url}/v2` })
    expect(database.secret(ws, `conexao:${id}:token`)).not.toBeNull()
  }, 20_000)

  test('http:// outside localhost is refused, as in signup', async () => {
    const id = await createWithToken()
    const r = await request('PATCH', `/api/w/${ws}/connections/${id}`, { url: 'http://exemplo.com/mcp' })
    expect(r.status).toBe(400)
    expect(database.secret(ws, `conexao:${id}:token`)).not.toBeNull()
    expect(database.connection(id)?.url).toBe(a.url)
  }, 20_000)

  test('the audit does not store the address secret', async () => {
    const id = await createWithToken()
    const url = 'https://ana:senha-da-url@127.0.0.1:1/mcp?api_key=chave-da-url&modo=x'
    const r = await request('PATCH', `/api/w/${ws}/connections/${id}`, { url })
    expect(r.status).toBe(200)
    expect(database.connection(id)?.url).toBe(url)
    const m = database.changes(ws, { alvoId: id, alvoTipo: 'conexao' })[0]
    const text = JSON.stringify(m)
    expect(text).not.toContain('senha-da-url')
    expect(text).not.toContain('chave-da-url')
    expect(m?.depois.url).toBe('https://127.0.0.1:1/mcp?api_key=[oculto]&modo=[oculto]')
  }, 20_000)
})

describe('local command connection (stdio)', () => {
  const createStdio = async () => {
    const r = await request('POST', `/api/w/${ws}/connections`, {
      app: 'mcp',
      nome: 'Local',
      transporte: 'stdio',
      url: '/caminho/que/nao/existe/broto-mcp',
      args: ['--porta', '1'],
      autenticacao: 'token',
      token: 'segredo-local',
    })
    expect(r.status).toBe(201)
    return r.dados.conexao.id as string
  }

  test('other args: the token goes away and the connection asks to sign in', async () => {
    const id = await createStdio()
    const args = [
      '--token',
      'tok-no-arg',
      '--api-key=chave-no-arg',
      'GITHUB_TOKEN=ghtok-no-arg',
      '--porta',
      '2',
    ]
    const r = await request('PATCH', `/api/w/${ws}/connections/${id}`, { args })
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('needs-login')
    expect(database.secret(ws, `conexao:${id}:token`)).toBeNull()
    expect(database.connection(id)?.args).toEqual(args)

    const m = database.changes(ws, { alvoId: id, alvoTipo: 'conexao' })[0]
    const text = JSON.stringify(m)
    for (const s of ['tok-no-arg', 'chave-no-arg', 'ghtok-no-arg']) expect(text).not.toContain(s)
    expect(m?.depois.args).toEqual([
      '--token',
      '[oculto]',
      '--api-key=[oculto]',
      'GITHUB_TOKEN=[oculto]',
      '--porta',
      '2',
    ])
    expect(m?.depois.credenciais).toBe('apagadas')
  }, 20_000)

  test('same command and same args: the token stays', async () => {
    const id = await createStdio()
    await request('PATCH', `/api/w/${ws}/connections/${id}`, { args: ['--porta', '1'], nome: 'Local 2' })
    expect(database.secret(ws, `conexao:${id}:token`)).not.toBeNull()
  }, 20_000)
})
