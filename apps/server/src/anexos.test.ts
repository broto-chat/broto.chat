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
    const longo = attachmentName(`${'x'.repeat(200)}.xlsx`)
    expect(longo.length).toBe(120)
    expect(longo.endsWith('.xlsx')).toBe(true)
    expect(attachmentName('   ')).toBe('')
  })
  test('browser type when it is a type; otherwise by extension', () => {
    expect(attachmentType('image/png', 'x.bin')).toBe('image/png')
    expect(attachmentType('', 'Relatório.PDF')).toBe('application/pdf')
    expect(attachmentType('lixo', 'a.zzz')).toBe('application/octet-stream')
  })
})

const dir = temporaryFolder('broto-anexos-')
const banco = new Db()
let app: ReturnType<typeof createApp>
let ws = ''
const cookies: Record<string, string> = {}

const pede = async (
  quem: string,
  metodo: string,
  caminho: string,
  corpo?: unknown,
  headers: Record<string, string> = {},
) => {
  const bruto = corpo instanceof Uint8Array
  const r = await app.app.request(`http://localhost${caminho}`, {
    method: metodo,
    headers: {
      ...(corpo && !bruto ? { 'content-type': 'application/json' } : {}),
      ...(cookies[quem] ? { cookie: cookies[quem] } : {}),
      ...headers,
    },
    ...(corpo ? { body: bruto ? corpo : JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookies[quem] = sc.split(';')[0] ?? ''
  return r
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  app = createApp({ config: cfg, db: banco, cifra: await createCipher('s'.repeat(32)) })
  const r = await pede('ana', 'POST', '/api/account/signup', {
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
  const [seiva] = banco.agents(ws)
  const ana = banco.personByEmail('ana@anexo.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conv = banco.createFastConversation(ws, ana.id, seiva)
  const conteudo = new TextEncoder().encode('nome,valor\nacme,10\n')
  const url = `/api/w/${ws}/conversations/${conv.id}/attachments`

  expect(
    (await pede('ana', 'POST', url, conteudo, { 'content-type': 'text/plain', 'x-nome': 'a.csv' })).status,
  ).toBe(415)
  expect(
    (
      await pede('ana', 'POST', url, new Uint8Array(), {
        'content-type': 'application/octet-stream',
        'x-nome': 'a.csv',
      })
    ).status,
  ).toBe(400)

  const up = await pede('ana', 'POST', url, conteudo, {
    'content-type': 'application/octet-stream',
    'x-nome': encodeURIComponent('Clientes ação.csv'),
    'x-tipo': 'text/csv',
  })
  expect(up.status).toBe(200)
  const a = (await up.json()) as { id: string; nome: string; mime: string; tamanho: number }
  expect(a).toMatchObject({ nome: 'Clientes ação.csv', mime: 'text/csv', tamanho: conteudo.length })

  const envia = await pede('ana', 'POST', `/api/w/${ws}/conversations/${conv.id}/messages`, {
    texto: '',
    anexos: [a.id],
  })
  expect(envia.status).toBe(201)
  const m = (await envia.json()) as { partes: unknown[] }
  expect(m.partes).toEqual([
    { tipo: 'attachment', id: a.id, nome: a.nome, mime: 'text/csv', tamanho: conteudo.length },
  ])
  const de_novo = await pede('ana', 'POST', `/api/w/${ws}/conversations/${conv.id}/messages`, {
    texto: 'x',
    anexos: [a.id],
  })
  expect(de_novo.status).toBe(400)
  expect(
    (await pede('ana', 'POST', `/api/w/${ws}/conversations/${conv.id}/messages`, { texto: '' })).status,
  ).toBe(400)

  const baixa = await pede('ana', 'GET', `/api/w/${ws}/attachments/${a.id}`)
  expect(baixa.status).toBe(200)
  expect(baixa.headers.get('content-type')).toBe('application/octet-stream')
  expect(baixa.headers.get('content-disposition')).toStartWith('attachment;')
  expect(baixa.headers.get('x-content-type-options')).toBe('nosniff')
  expect(new Uint8Array(await baixa.arrayBuffer())).toEqual(conteudo)

  // outra pessoa do workspace, fora da conversa, não baixa
  await pede('bia', 'POST', '/api/account/signup', {
    nome: 'Bia',
    email: 'bia@anexo.test',
    senha: 'senha-bem-longa-1',
  })
  expect((await pede('bia', 'GET', `/api/w/${ws}/attachments/${a.id}`)).status).toBe(404)

  // a execução copia o anexo para a pasta do agente, em recebidos/
  const destino = join(pastaDoAgente(dir, seiva.id), receivedPath(a))
  for (let i = 0; i < 50 && !existsSync(destino); i++) await Bun.sleep(100)
  expect(readFileSync(destino, 'utf8')).toBe('nome,valor\nacme,10\n')
})
