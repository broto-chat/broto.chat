/**
 * Conexões robustas: cabeçalhos extras (valores só no cofre), reconectar sem perder quem usa,
 * outra conta do mesmo app e o Datadog do catálogo.
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { type Cifra, criaCifra } from './cifra'

const dir = pastaTemporaria('broto-cabecalhos-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
const banco = new Banco()
let app: ReturnType<typeof criaApp>
let cifra: Cifra
let cookie = ''
let ws = ''

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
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

beforeAll(async () => {
  cifra = await criaCifra('x'.repeat(32))
  // sem rede: abrir a conexão falha na hora, a conexão fica criada em erro
  app = criaApp({
    config: cfg,
    db: banco,
    cifra,
  })
  const r = await pede('POST', '/api/account/signup', {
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

const segredo = async (id: string, tipo: string) => {
  const v = banco.segredo(ws, `conexao:${id}:${tipo}`)
  return v ? cifra.decifra(v) : undefined
}

describe('cabeçalhos extras', () => {
  test('o valor vai para o cofre; a conexão só mostra os nomes', async () => {
    const r = await pede('POST', `/api/w/${ws}/connections`, {
      app: 'mcp',
      nome: 'Gateway',
      url: 'https://mcp.exemplo.invalid/mcp',
      autenticacao: 'nenhuma',
      cabecalhos: [{ nome: 'X-API-Key', valor: 'chave-secreta-123' }],
    })
    expect(r.status).toBe(201)
    expect(r.dados.conexao.cabecalhos).toEqual(['X-API-Key'])
    expect(JSON.stringify(r.dados)).not.toContain('chave-secreta-123')
    const lista = await pede('GET', `/api/w/${ws}/connections`)
    expect(JSON.stringify(lista.dados)).not.toContain('chave-secreta-123')
    expect(JSON.parse((await segredo(r.dados.conexao.id, 'cabecalhos')) as string)).toEqual([
      { nome: 'X-API-Key', valor: 'chave-secreta-123' },
    ])
  })

  test('recusa cabeçalho do protocolo, repetido, com quebra de linha ou num comando local', async () => {
    const base = { app: 'mcp', nome: 'X', url: 'https://mcp.exemplo.invalid/mcp', autenticacao: 'nenhuma' }
    for (const cabecalhos of [
      [{ nome: 'Host', valor: 'a' }],
      [{ nome: 'Mcp-Session-Id', valor: 'a' }],
      [
        { nome: 'X-Chave', valor: 'a' },
        { nome: 'x-chave', valor: 'b' },
      ],
      [{ nome: 'X-Chave', valor: 'a\r\nX-Outro: b' }],
      [{ nome: 'Nome com espaço', valor: 'a' }],
      [{ nome: 'X-Vazio', valor: '' }],
    ]) {
      const r = await pede('POST', `/api/w/${ws}/connections`, { ...base, cabecalhos })
      expect(r.status).toBe(400)
    }
  })

  test('mudar o endereço apaga os cabeçalhos guardados', async () => {
    const r = await pede('POST', `/api/w/${ws}/connections`, {
      app: 'mcp',
      nome: 'Muda',
      url: 'https://mcp.exemplo.invalid/mcp',
      autenticacao: 'nenhuma',
      cabecalhos: [{ nome: 'X-API-Key', valor: 'vale-so-aqui' }],
    })
    const id = r.dados.conexao.id
    const m = await pede('PATCH', `/api/w/${ws}/connections/${id}`, {
      url: 'https://outro.exemplo.invalid/mcp',
    })
    expect(m.status).toBe(200)
    expect(m.dados.cabecalhos).toEqual([])
    expect(await segredo(id, 'cabecalhos')).toBeUndefined()
  })
})

describe('reconectar', () => {
  test('troca o token e os cabeçalhos sem perder quem usa', async () => {
    const r = await pede('POST', `/api/w/${ws}/connections`, {
      app: 'github',
      nome: 'GitHub da empresa',
      token: 'ghp_antigo',
    })
    const id = r.dados.conexao.id
    const agentes = (await pede('GET', `/api/w/${ws}/agents`)).dados as Json[]
    const comAcesso = agentes.filter((a) => a.acessos[`app:${id}`]).length
    const n = await pede('POST', `/api/w/${ws}/connections/${id}/reconnect`, {
      token: 'ghp_novo',
      cabecalhos: [{ nome: 'X-GitHub-Api-Version', valor: '2022-11-28' }],
    })
    expect(n.status).toBe(200)
    expect(await segredo(id, 'token')).toBe('ghp_novo')
    expect(n.dados.conexao.cabecalhos).toEqual(['X-GitHub-Api-Version'])
    const depois = (await pede('GET', `/api/w/${ws}/agents`)).dados as Json[]
    expect(depois.filter((a) => a.acessos[`app:${id}`]).length).toBe(comAcesso)
  })

  test('token só vale para conexão por token; OAuth esquece a entrada de antes', async () => {
    const r = await pede('POST', `/api/w/${ws}/connections`, { app: 'notion' })
    const id = r.dados.conexao.id
    expect((await pede('POST', `/api/w/${ws}/connections/${id}/reconnect`, { token: 'x' })).status).toBe(400)
    banco.guardaSegredo(ws, `conexao:${id}:oauth`, await cifra.cifra('{"tokens":{"access_token":"velho"}}'))
    await pede('POST', `/api/w/${ws}/connections/${id}/reconnect`, {})
    expect((await segredo(id, 'oauth')) ?? '').not.toContain('velho')
  })
})

describe('outra conta do mesmo app', () => {
  test('duas conexões do GitHub com nomes e prefixos diferentes', async () => {
    const a = await pede('POST', `/api/w/${ws}/connections`, {
      app: 'github',
      nome: 'GitHub pessoal',
      token: 'ghp_a',
    })
    const b = await pede('POST', `/api/w/${ws}/connections`, {
      app: 'github',
      nome: 'GitHub do cliente',
      token: 'ghp_b',
    })
    expect(a.status).toBe(201)
    expect(b.status).toBe(201)
    expect(a.dados.conexao.slug).not.toBe(b.dados.conexao.slug)
    expect(await segredo(b.dados.conexao.id, 'token')).toBe('ghp_b')
  })
})

describe('Datadog', () => {
  test('entra por token de acesso, num endereço regional, sem ligar todos os grupos', async () => {
    const r = await pede('POST', `/api/w/${ws}/connections`, {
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
    expect(await segredo(r.dados.conexao.id, 'token')).toBe('ddpat_123')
  })
})
