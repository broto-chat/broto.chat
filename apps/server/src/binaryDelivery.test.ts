/** Arquivo binário entregue por um agente: baixa com o tipo e o nome certos, nunca como texto. */

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { pastaDoAgente } from '@broto/engine'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-entrega-binaria-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
const database = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('b'.repeat(32)) })
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@binaria.test', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const delivery = (path: string, title: string, data: Uint8Array | string) => {
  const [agent] = database.agents(ws)
  if (!agent) throw new Error('sem agente')
  const folder = pastaDoAgente(cfg.DATA_DIR, agent.id)
  mkdirSync(join(folder, 'provas'), { recursive: true })
  writeFileSync(join(folder, path), data)
  const e = database.createDelivery({
    workspaceId: ws,
    agenteId: agent.id,
    execucaoId: null,
    titulo: title,
    formato: path.split('.').pop() ?? 'bin',
    caminho: path,
    tamanho: typeof data === 'string' ? data.length : data.length,
  })
  return app.app.request(`http://localhost/api/w/${ws}/deliveries/${e.id}/file`, { headers: { cookie } })
}

test('video, zip, no extension and text: each with its own type and the name with extension', async () => {
  const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01])
  const v = await delivery('provas/parte-1.webm', 'DEV-703: test recording (part 1)', webm)
  expect(v.headers.get('content-type')).toBe('video/webm')
  expect(v.headers.get('content-disposition')).toBe(
    `inline; filename*=UTF-8''${encodeURIComponent('DEV-703 test recording (part 1).webm')}`,
  )
  expect(new Uint8Array(await v.arrayBuffer())).toEqual(webm)

  const z = await delivery(
    'provas/prints.zip',
    'prints do teste',
    new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]),
  )
  expect(z.headers.get('content-type')).toBe('application/zip')
  expect(z.headers.get('content-disposition')).toStartWith('attachment;')
  expect(z.headers.get('content-disposition')).toContain('prints%20do%20teste.zip')

  const rawText = await delivery('provas/dump', 'dump', new Uint8Array([0, 1, 2, 3, 255]))
  expect(rawText.headers.get('content-type')).toBe('application/octet-stream')

  const text = await delivery('provas/notas', 'notas', 'linha 1\nlinha 2')
  expect(text.headers.get('content-type')).toBe('text/plain; charset=utf-8')

  const html = await delivery('provas/pagina.html', 'pagina', '<script>alert(1)</script>')
  expect(html.headers.get('content-type')).toBe('text/plain; charset=utf-8')
  expect(html.headers.get('x-content-type-options')).toBe('nosniff')
})
