/** ADR 0068: anexos nas mensagens. Sem rede. */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { pastaDoAgente } from '@broto/engine'
import { receivedPath } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { attachmentName, attachmentType } from './http/file'

setDefaultTimeout(30_000)

describe('attachment name and type', () => {
  test('no folder or control characters, extension kept when cutting', () => {
    expect(attachmentName('../../etc/passwd')).toBe('passwd')
    expect(attachmentName('C:\\fotos\\tela 1.png')).toBe('tela 1.png')
    expect(attachmentName('...oculto')).toBe('oculto')
    expect(attachmentName('a\u0000b<c>.txt')).toBe('abc.txt')
    const long = attachmentName(`${'x'.repeat(200)}.xlsx`)
    expect(long.length).toBe(120)
    expect(long.endsWith('.xlsx')).toBe(true)
    expect(attachmentName('   ')).toBe('')
  })
  test('browser type when it is a type; otherwise by extension', () => {
    expect(attachmentType('image/png', 'x.bin')).toBe('image/png')
    expect(attachmentType('', 'Relatório.PDF')).toBe('application/pdf')
    expect(attachmentType('lixo', 'a.zzz')).toBe('application/octet-stream')
  })
})

const dir = temporaryFolder('broto-anexos-')
const database = new Db()
let app: ReturnType<typeof createApp>
let ws = ''
const cookies: Record<string, string> = {}

const request = async (
  who: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) => {
  const raw = body instanceof Uint8Array
  const r = await app.app.request(`http://localhost${path}`, {
    method: method,
    headers: {
      ...(body && !raw ? { 'content-type': 'application/json' } : {}),
      ...(cookies[who] ? { cookie: cookies[who] } : {}),
      ...headers,
    },
    ...(body ? { body: raw ? body : JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookies[who] = sc.split(';')[0] ?? ''
  return r
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  app = createApp({ config: cfg, db: database, cifra: await createCipher('s'.repeat(32)) })
  const r = await request('ana', 'POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@anexo.test',
    senha: 'senha-bem-longa-1',
  })
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('uploads, goes in a message only once, downloads safely and reaches the agent folder', async () => {
  const [seiva] = database.agents(ws)
  const ana = database.personByEmail('ana@anexo.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conversation = database.createFastConversation(ws, ana.id, seiva)
  const content = new TextEncoder().encode('nome,valor\nacme,10\n')
  const url = `/api/w/${ws}/conversations/${conversation.id}/attachments`

  expect(
    (await request('ana', 'POST', url, content, { 'content-type': 'text/plain', 'x-nome': 'a.csv' })).status,
  ).toBe(415)
  expect(
    (
      await request('ana', 'POST', url, new Uint8Array(), {
        'content-type': 'application/octet-stream',
        'x-nome': 'a.csv',
      })
    ).status,
  ).toBe(400)

  const up = await request('ana', 'POST', url, content, {
    'content-type': 'application/octet-stream',
    'x-nome': encodeURIComponent('Clientes ação.csv'),
    'x-tipo': 'text/csv',
  })
  expect(up.status).toBe(200)
  const a = (await up.json()) as { id: string; nome: string; mime: string; tamanho: number }
  expect(a).toMatchObject({ nome: 'Clientes ação.csv', mime: 'text/csv', tamanho: content.length })

  const send = await request('ana', 'POST', `/api/w/${ws}/conversations/${conversation.id}/messages`, {
    texto: '',
    anexos: [a.id],
  })
  expect(send.status).toBe(201)
  const m = (await send.json()) as { partes: unknown[] }
  expect(m.partes).toEqual([
    { tipo: 'attachment', id: a.id, nome: a.nome, mime: 'text/csv', tamanho: content.length },
  ])
  const again = await request('ana', 'POST', `/api/w/${ws}/conversations/${conversation.id}/messages`, {
    texto: 'x',
    anexos: [a.id],
  })
  expect(again.status).toBe(400)
  expect(
    (await request('ana', 'POST', `/api/w/${ws}/conversations/${conversation.id}/messages`, { texto: '' }))
      .status,
  ).toBe(400)

  const download = await request('ana', 'GET', `/api/w/${ws}/attachments/${a.id}`)
  expect(download.status).toBe(200)
  expect(download.headers.get('content-type')).toBe('application/octet-stream')
  expect(download.headers.get('content-disposition')).toStartWith('attachment;')
  expect(download.headers.get('x-content-type-options')).toBe('nosniff')
  expect(new Uint8Array(await download.arrayBuffer())).toEqual(content)

  // outra pessoa do workspace, fora da conversa, não baixa
  await request('bia', 'POST', '/api/account/signup', {
    nome: 'Bia',
    email: 'bia@anexo.test',
    senha: 'senha-bem-longa-1',
  })
  expect((await request('bia', 'GET', `/api/w/${ws}/attachments/${a.id}`)).status).toBe(404)

  // a execução copia o anexo para a pasta do agente, em recebidos/
  const destination = join(pastaDoAgente(dir, seiva.id), receivedPath(a))
  for (let i = 0; i < 50 && !existsSync(destination); i++) await Bun.sleep(100)
  expect(readFileSync(destination, 'utf8')).toBe('nome,valor\nacme,10\n')
})
