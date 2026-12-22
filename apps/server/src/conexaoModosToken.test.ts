/**
 * Jira e Confluence por token (ADR 0055): token de API pessoal vira `Basic base64(email:token)`,
 * chave de conta de serviço vai como Bearer, e nada disso vale para um app que não aceita.
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { type Cifra, criaCifra } from './cifra'

const dir = pastaTemporaria('broto-modos-token-')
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
    email: 'ana@modos.test',
    senha: '12345678',
  })
  ws = r.dados.workspaces[0].id
})
afterAll(async () => {
  await app.apps.encerra()
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const tokenGuardado = async (id: string) => cifra.decifra(banco.segredo(ws, `conexao:${id}:token`) as string)

describe('Atlassian por token', () => {
  test('token de API pessoal vira Basic com o e-mail', async () => {
    const r = await pede('POST', `/api/w/${ws}/connections`, {
      app: 'atlassian',
      modoToken: 'pessoal',
      email: 'ana@empresa.com',
      token: 'ATATT-token',
    })
    expect(r.status).toBe(201)
    expect(r.dados.conexao).toMatchObject({ app: 'atlassian', autenticacao: 'token' })
    expect(await tokenGuardado(r.dados.conexao.id)).toBe(
      `Basic ${Buffer.from('ana@empresa.com:ATATT-token').toString('base64')}`,
    )
    expect(JSON.stringify(r.dados)).not.toContain('ATATT')
  })

  test('chave de conta de serviço fica como está (vai como Bearer)', async () => {
    const r = await pede('POST', `/api/w/${ws}/connections`, {
      app: 'atlassian',
      nome: 'Jira (serviço)',
      modoToken: 'servico',
      token: 'chave-de-servico',
    })
    expect(r.status).toBe(201)
    expect(await tokenGuardado(r.dados.conexao.id)).toBe('chave-de-servico')
  })

  test('recusas: sem e-mail, e-mail inválido, modo desconhecido, e-mail sem modo, chave com espaço', async () => {
    const base = { app: 'atlassian', token: 't' }
    expect((await pede('POST', `/api/w/${ws}/connections`, { ...base, modoToken: 'pessoal' })).status).toBe(
      400,
    )
    expect(
      (
        await pede('POST', `/api/w/${ws}/connections`, {
          ...base,
          modoToken: 'pessoal',
          email: 'nao-e-email',
        })
      ).status,
    ).toBe(400)
    expect((await pede('POST', `/api/w/${ws}/connections`, { ...base, modoToken: 'outro' })).status).toBe(400)
    expect((await pede('POST', `/api/w/${ws}/connections`, { ...base, email: 'a@b.co' })).status).toBe(400)
    expect(
      (
        await pede('POST', `/api/w/${ws}/connections`, {
          app: 'atlassian',
          modoToken: 'servico',
          token: 'Basic x',
        })
      ).status,
    ).toBe(400)
    // outro app não tem esses modos
    expect(
      (
        await pede('POST', `/api/w/${ws}/connections`, {
          app: 'github',
          modoToken: 'pessoal',
          token: 't',
          email: 'a@b.co',
        })
      ).status,
    ).toBe(400)
  })
})
