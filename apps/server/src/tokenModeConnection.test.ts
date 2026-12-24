/**
 * Jira e Confluence por token (ADR 0055): token de API pessoal vira `Basic base64(email:token)`,
 * chave de conta de serviço vai como Bearer, e nada disso vale para um app que não aceita.
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { type Cipher, createCipher } from './cipher'

const dir = temporaryFolder('broto-modos-token-')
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

const savedToken = async (id: string) => cipher.decifra(database.secret(ws, `conexao:${id}:token`) as string)

describe('Atlassian by token', () => {
  test('personal API token becomes Basic with the email', async () => {
    const r = await request('POST', `/api/w/${ws}/connections`, {
      app: 'atlassian',
      modoToken: 'pessoal',
      email: 'ana@empresa.com',
      token: 'ATATT-token',
    })
    expect(r.status).toBe(201)
    expect(r.dados.conexao).toMatchObject({ app: 'atlassian', autenticacao: 'token' })
    expect(await savedToken(r.dados.conexao.id)).toBe(
      `Basic ${Buffer.from('ana@empresa.com:ATATT-token').toString('base64')}`,
    )
    expect(JSON.stringify(r.dados)).not.toContain('ATATT')
  })

  test('service account key stays as is (goes as Bearer)', async () => {
    const r = await request('POST', `/api/w/${ws}/connections`, {
      app: 'atlassian',
      nome: 'Jira (serviço)',
      modoToken: 'servico',
      token: 'chave-de-servico',
    })
    expect(r.status).toBe(201)
    expect(await savedToken(r.dados.conexao.id)).toBe('chave-de-servico')
  })

  test('refusals: no email, invalid email, unknown mode, email without mode, key with space', async () => {
    const base = { app: 'atlassian', token: 't' }
    expect(
      (await request('POST', `/api/w/${ws}/connections`, { ...base, modoToken: 'pessoal' })).status,
    ).toBe(400)
    expect(
      (
        await request('POST', `/api/w/${ws}/connections`, {
          ...base,
          modoToken: 'pessoal',
          email: 'nao-e-email',
        })
      ).status,
    ).toBe(400)
    expect((await request('POST', `/api/w/${ws}/connections`, { ...base, modoToken: 'outro' })).status).toBe(
      400,
    )
    expect((await request('POST', `/api/w/${ws}/connections`, { ...base, email: 'a@b.co' })).status).toBe(400)
    expect(
      (
        await request('POST', `/api/w/${ws}/connections`, {
          app: 'atlassian',
          modoToken: 'servico',
          token: 'Basic x',
        })
      ).status,
    ).toBe(400)
    // outro app não tem esses modos
    expect(
      (
        await request('POST', `/api/w/${ws}/connections`, {
          app: 'github',
          modoToken: 'pessoal',
          token: 't',
          email: 'a@b.co',
        })
      ).status,
    ).toBe(400)
  })
})
