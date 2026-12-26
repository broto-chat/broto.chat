/**
 * Integrações (ADR 0057): um app de fora escreve nos canais escolhidos com o próprio token, marca
 * agentes com @, e nunca passa do canal que recebeu. Sem rede.
 */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-integracoes-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'https://broto.exemplo.com',
  CADASTRO_ABERTO: 'true',
  LIMITE_TENTATIVAS: '1000',
})
const database = new Db()
let app: ReturnType<typeof createApp>

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const request = async (method: string, path: string, body?: unknown, cab: Record<string, string> = {}) => {
  const r = await app.app.request(`https://broto.exemplo.com${path}`, {
    method: method,
    headers: { 'content-type': 'application/json', ...cab },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const text = await r.text()
  let data: Json = null
  try {
    data = JSON.parse(text)
  } catch {}
  return {
    status: r.status,
    dados: data,
    texto: text,
    cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '',
  }
}

let cookie = ''
let ws = ''
let product = ''
let sales = ''
const asOwner = (m: string, c: string, b?: unknown) => request(m, c, b, { cookie })

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('i'.repeat(32)) })
  const r = await request('POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@int.test',
    senha: 'senha-bem-longa-1',
  })
  cookie = r.cookie
  ws = r.dados.workspaces[0].id
  product = database.createConversation(ws, 'channel', 'produto', []).id
  sales = database.createConversation(ws, 'channel', 'vendas', []).id
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

describe('integrations', () => {
  let token = ''
  let id = ''

  test('creates with the chosen channels; the token appears once and the database keeps only the hash', async () => {
    const r = await asOwner('POST', `/api/w/${ws}/integrations`, {
      nome: 'Support bot',
      canais: [product],
    })
    expect(r.status).toBe(201)
    token = r.dados.token
    id = r.dados.integracao.id
    expect(token).toMatch(/^brti_/)
    expect(r.dados.endereco).toBe('https://broto.exemplo.com/api/v1')
    expect(r.dados.integracao.prefixo).toBe(token.slice(0, 9))
    const list = await asOwner('GET', `/api/w/${ws}/integrations`)
    expect(list.texto).not.toContain(token)
    expect(JSON.stringify(database.integrations(ws))).not.toContain(token)
  })

  test('channel from another workspace is refused', async () => {
    const r = await asOwner('POST', `/api/w/${ws}/integrations`, { nome: 'X', canais: ['nao-existe'] })
    expect(r.status).toBe(400)
  })

  test('writes to the allowed channel, as herself, and @Seiva wakes Seiva', async () => {
    const auth = { authorization: `Bearer ${token}` }
    const channels = await request('GET', '/api/v1/channels', undefined, auth)
    expect(channels.dados).toEqual([{ id: product, nome: 'produto' }])
    const r = await request(
      'POST',
      '/api/v1/messages',
      { canal: '#produto', texto: 'Chamado 42 aberto. @Seiva pode olhar?' },
      auth,
    )
    expect(r.status).toBe(201)
    const m = database.messages(product).at(-1)
    expect(m).toMatchObject({ autorTipo: 'integration', autorId: id })
    expect(database.integration(id)?.usadaEm).not.toBeNull()
    const seiva = database.agents(ws).find((a) => a.nome === 'Seiva')
    expect(seiva).toBeTruthy()
    expect(database.participants(product).some((p) => p.id === seiva?.id)).toBe(true)
  })

  test('@ with a compound name calls only that agent', async () => {
    const make = async (name: string) =>
      (await asOwner('POST', `/api/w/${ws}/agents`, { nome: name, funcao: 'QA' })).dados.agente.id
    const short = await make('Teste')
    const long = await make('Teste Nina')
    const r = await request(
      'POST',
      '/api/v1/messages',
      { canal: '#produto', texto: '@Teste Nina pode olhar?' },
      { authorization: `Bearer ${token}` },
    )
    expect(r.status).toBe(201)
    const inChannel = database.participants(product).map((p) => p.id)
    expect(inChannel).toContain(long)
    expect(inChannel).not.toContain(short)
  })

  test('channel not allowed, wrong token and revoked token are refused', async () => {
    const auth = { authorization: `Bearer ${token}` }
    expect((await request('POST', '/api/v1/messages', { canal: sales, texto: 'oi' }, auth)).status).toBe(403)
    expect(
      (
        await request(
          'POST',
          '/api/v1/messages',
          { canal: '#produto', texto: 'oi' },
          { authorization: 'Bearer brti_errado_errado_errado_1234' },
        )
      ).status,
    ).toBe(401)
    expect((await request('GET', '/api/v1/channels')).status).toBe(401)
    expect((await asOwner('DELETE', `/api/w/${ws}/integrations/${id}`)).status).toBe(200)
    expect((await request('GET', '/api/v1/channels', undefined, auth)).status).toBe(401)
    expect((await asOwner('GET', `/api/w/${ws}/integrations`)).dados).toEqual([])
  })

  test('without login it does not create', async () => {
    expect((await request('POST', `/api/w/${ws}/integrations`, { nome: 'Y', canais: [] })).status).toBe(401)
  })
})
