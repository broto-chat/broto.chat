/**
 * Conexões robustas: cabeçalhos extras (valores só no cofre), reconectar sem perder quem usa,
 * outra conta do mesmo app e o Datadog do catálogo.
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { type Cipher, createCipher } from './cipher'

const dir = temporaryFolder('broto-cabecalhos-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
const database = new Db()
let app: ReturnType<typeof createApp>
let cipher: Cipher
let cookie = ''
let ws = ''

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
  cipher = await createCipher('x'.repeat(32))
  // sem rede: abrir a conexão falha na hora, a conexão fica criada em erro
  app = createApp({
    config: cfg,
    db: database,
    cifra: cipher,
  })
  const r = await request('POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@cabecalhos.test',
    senha: '12345678',
  })
  ws = r.dados.workspaces[0].id
})
afterAll(async () => {
  await app.apps.encerra()
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const secret = async (id: string, type: string) => {
  const v = database.secret(ws, `conexao:${id}:${type}`)
  return v ? cipher.decifra(v) : undefined
}

describe('extra headers', () => {
  test('the value goes to the vault; the connection only shows the names', async () => {
    const r = await request('POST', `/api/w/${ws}/connections`, {
      app: 'mcp',
      nome: 'Gateway',
      url: 'https://mcp.exemplo.invalid/mcp',
      autenticacao: 'nenhuma',
      cabecalhos: [{ nome: 'X-API-Key', valor: 'chave-secreta-123' }],
    })
    expect(r.status).toBe(201)
    expect(r.dados.conexao.cabecalhos).toEqual(['X-API-Key'])
    expect(JSON.stringify(r.dados)).not.toContain('chave-secreta-123')
    const list = await request('GET', `/api/w/${ws}/connections`)
    expect(JSON.stringify(list.dados)).not.toContain('chave-secreta-123')
    expect(JSON.parse((await secret(r.dados.conexao.id, 'cabecalhos')) as string)).toEqual([
      { nome: 'X-API-Key', valor: 'chave-secreta-123' },
    ])
  })

  test('refuses protocol header, repeated, with line break or on a local command', async () => {
    const base = { app: 'mcp', nome: 'X', url: 'https://mcp.exemplo.invalid/mcp', autenticacao: 'nenhuma' }
    for (const headers of [
      [{ nome: 'Host', valor: 'a' }],
      [{ nome: 'Mcp-Session-Id', valor: 'a' }],
      [
        { nome: 'X-Chave', valor: 'a' },
        { nome: 'x-chave', valor: 'b' },
      ],
      [{ nome: 'X-Chave', valor: 'a\r\nX-Outro: b' }],
      [{ nome: 'Name with space', valor: 'a' }],
      [{ nome: 'X-Vazio', valor: '' }],
    ]) {
      const r = await request('POST', `/api/w/${ws}/connections`, { ...base, cabecalhos: headers })
      expect(r.status).toBe(400)
    }
  })

  test('changing the address deletes the stored headers', async () => {
    const r = await request('POST', `/api/w/${ws}/connections`, {
      app: 'mcp',
      nome: 'Muda',
      url: 'https://mcp.exemplo.invalid/mcp',
      autenticacao: 'nenhuma',
      cabecalhos: [{ nome: 'X-API-Key', valor: 'vale-so-aqui' }],
    })
    const id = r.dados.conexao.id
    const m = await request('PATCH', `/api/w/${ws}/connections/${id}`, {
      url: 'https://outro.exemplo.invalid/mcp',
    })
    expect(m.status).toBe(200)
    expect(m.dados.cabecalhos).toEqual([])
    expect(await secret(id, 'cabecalhos')).toBeUndefined()
  })
})

describe('reconnect', () => {
  test('swaps the token and the headers without losing who uses it', async () => {
    const r = await request('POST', `/api/w/${ws}/connections`, {
      app: 'github',
      nome: 'GitHub da empresa',
      token: 'ghp_antigo',
    })
    const id = r.dados.conexao.id
    const agents = (await request('GET', `/api/w/${ws}/agents`)).dados as Json[]
    const withAccess = agents.filter((a) => a.acessos[`app:${id}`]).length
    const n = await request('POST', `/api/w/${ws}/connections/${id}/reconnect`, {
      token: 'ghp_novo',
      cabecalhos: [{ nome: 'X-GitHub-Api-Version', valor: '2022-11-28' }],
    })
    expect(n.status).toBe(200)
    expect(await secret(id, 'token')).toBe('ghp_novo')
    expect(n.dados.conexao.cabecalhos).toEqual(['X-GitHub-Api-Version'])
    const after = (await request('GET', `/api/w/${ws}/agents`)).dados as Json[]
    expect(after.filter((a) => a.acessos[`app:${id}`]).length).toBe(withAccess)
  })

  test('token only counts for token connection; OAuth forgets the earlier entry', async () => {
    const r = await request('POST', `/api/w/${ws}/connections`, { app: 'notion' })
    const id = r.dados.conexao.id
    expect((await request('POST', `/api/w/${ws}/connections/${id}/reconnect`, { token: 'x' })).status).toBe(
      400,
    )
    database.saveSecret(ws, `conexao:${id}:oauth`, await cipher.cifra('{"tokens":{"access_token":"velho"}}'))
    await request('POST', `/api/w/${ws}/connections/${id}/reconnect`, {})
    expect((await secret(id, 'oauth')) ?? '').not.toContain('velho')
  })
})

describe('another account of the same app', () => {
  test('two GitHub connections with different names and prefixes', async () => {
    const a = await request('POST', `/api/w/${ws}/connections`, {
      app: 'github',
      nome: 'GitHub pessoal',
      token: 'ghp_a',
    })
    const b = await request('POST', `/api/w/${ws}/connections`, {
      app: 'github',
      nome: 'GitHub do cliente',
      token: 'ghp_b',
    })
    expect(a.status).toBe(201)
    expect(b.status).toBe(201)
    expect(a.dados.conexao.slug).not.toBe(b.dados.conexao.slug)
    expect(await secret(b.dados.conexao.id, 'token')).toBe('ghp_b')
  })
})

describe('Datadog', () => {
  test('gets in by access token, on a regional address, without turning on all the groups', async () => {
    const r = await request('POST', `/api/w/${ws}/connections`, {
      app: 'datadog',
      modoToken: 'token',
      token: 'ddpat_123',
      url: 'https://mcp.datadoghq.eu/v1/mcp?toolsets=all',
    })
    expect(r.status).toBe(201)
    expect(r.dados.conexao).toMatchObject({
      app: 'datadog',
      autenticacao: 'token',
      url: 'https://mcp.datadoghq.eu/v1/mcp',
    })
    expect(await secret(r.dados.conexao.id, 'token')).toBe('ddpat_123')
  })
})
