/** ADR 0066: a cor do workspace. Sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-cor-')
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

const request = async (method: string, path: string, body?: unknown) => {
  const r = await app.app.request(`http://localhost${path}`, {
    method: method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  // biome-ignore lint/suspicious/noExplicitAny: resposta de teste, conferida com expect
  const data: any = await r.json().catch(() => null)
  return { status: r.status, dados: data }
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  app = createApp({ config: cfg, db: new Db(), cifra: await createCipher('s'.repeat(32)) })
  const r = await request('POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@cor.test',
    senha: 'senha-bem-longa-1',
  })
  ws = r.dados.workspaces[0].id
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('the color is stored in lowercase, goes back to default with null and refuses what is not #rrggbb', async () => {
  const r = await request('PATCH', `/api/w/${ws}`, { ajustes: { cor: '#7C5CFF' } })
  expect(r.status).toBe(200)
  expect(r.dados.ajustes.cor).toBe('#7c5cff')
  expect((await request('GET', `/api/w/${ws}`)).dados.workspace.ajustes.cor).toBe('#7c5cff')
  expect((await request('PATCH', `/api/w/${ws}`, { ajustes: { cor: 'red' } })).status).toBe(400)
  expect((await request('PATCH', `/api/w/${ws}`, { ajustes: { cor: '#7c5cff;x' } })).status).toBe(400)
  const rollback = await request('PATCH', `/api/w/${ws}`, { ajustes: { cor: null } })
  expect(rollback.dados.ajustes.cor).toBeNull()
})

test('the workspace is born with a symbol that is not Broto, and Broto is refused afterwards', async () => {
  const symbol = (await request('GET', `/api/w/${ws}`)).dados.workspace.ajustes.simbolo
  expect(symbol).toMatch(/^icone:[a-z]+:[a-z]+$/)
  expect(symbol.startsWith('icone:mascote:')).toBe(false)
  const r = await request('PATCH', `/api/w/${ws}`, { ajustes: { simbolo: 'icone:estrela:bleu' } })
  expect(r.dados.ajustes.simbolo).toBe('icone:estrela:bleu')
  expect(
    (await request('PATCH', `/api/w/${ws}`, { ajustes: { simbolo: 'icone:mascote:ouro' } })).status,
  ).toBe(400)
  expect((await request('PATCH', `/api/w/${ws}`, { ajustes: { simbolo: 'icone:dragao:bleu' } })).status).toBe(
    400,
  )
})

test('the logo accepts only an image and goes out with null', async () => {
  const logo = 'data:image/png;base64,iVBORw0KGgo='
  expect((await request('PATCH', `/api/w/${ws}`, { ajustes: { logo } })).dados.ajustes.logo).toBe(logo)
  expect(
    (await request('PATCH', `/api/w/${ws}`, { ajustes: { logo: 'data:image/svg+xml;base64,x' } })).status,
  ).toBe(400)
  expect((await request('PATCH', `/api/w/${ws}`, { ajustes: { logo: null } })).dados.ajustes.logo).toBeNull()
})
