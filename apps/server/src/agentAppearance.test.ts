import { afterAll, expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import {
  AUTOMATIC_EXPRESSIONS,
  automaticAppearance,
  automaticExpression,
  BROTO_COLORS,
  BROTO_HATS,
} from '@broto/types'
import { createApp } from './app'
import { createCipher } from './cipher'

const { app, encerra } = createApp({
  config: config({
    DATA_DIR: '/tmp/broto-aparencia',
    OLLAMA_URL: 'http://127.0.0.1:1',
    CADASTRO_ABERTO: 'true',
  }),
  db: new Db(),
  cifra: await createCipher('q'.repeat(32)),
})
afterAll(() => encerra())

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
let cookie = ''
const request = async (method: string, path: string, body?: unknown) => {
  const r = await app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { status: r.status, dados: (await r.json().catch(() => ({}))) as Json }
}

test('automaticAppearance: does not repeat hat + color and repeats only when pairs run out', () => {
  const used: { chapeu: string; cor: string }[] = []
  const pool = BROTO_HATS.filter((c) => c !== 'nenhum')
  const seen = new Set<string>()
  for (let i = 0; i < pool.length * BROTO_COLORS.length; i++) {
    const a = automaticAppearance(used)
    const key = `${a.chapeu}|${a.cor}`
    expect(seen.has(key)).toBe(false)
    seen.add(key)
    used.push(a)
  }
  expect(automaticAppearance(used).chapeu).toBe(pool[0] as never)
})

test('new agent gets a hat and color nobody uses; what the person picks wins', async () => {
  const ws = (
    await request('POST', '/api/account/signup', {
      nome: 'Rita',
      email: 'r@x.com',
      senha: 'senha-bem-longa-1',
    })
  ).dados.workspaces[0].id
  const a1 = (await request('POST', `/api/w/${ws}/agents`, { nome: 'Ana' })).dados.agente
  const a2 = (await request('POST', `/api/w/${ws}/agents`, { nome: 'Beto' })).dados.agente
  expect(a1.chapeu).not.toBe('nenhum')
  expect(`${a1.chapeu}|${a1.cor}`).not.toBe(`${a2.chapeu}|${a2.cor}`)

  const free = (await request('POST', `/api/w/${ws}/agents`, { nome: 'Caco', chapeu: 'nenhum', cor: 'rose' }))
    .dados.agente
  expect(free.chapeu).toBe('nenhum')
  expect(free.cor).toBe('rose')

  const changed = await request('PATCH', `/api/w/${ws}/agents/${a1.id}`, {
    chapeu: 'bruxa',
    expressao: 'heureux',
  })
  expect(changed.status).toBe(200)
  expect(changed.dados.chapeu).toBe('bruxa')
  expect(changed.dados.expressao).toBe('heureux')
  // não mexe nos outros agentes
  const other = (await request('GET', `/api/w/${ws}/agents/${a2.id}`)).dados.agente
  expect(other.chapeu).toBe(a2.chapeu)

  expect((await request('PATCH', `/api/w/${ws}/agents/${a1.id}`, { cor: '#aabbcc' })).status).toBe(400)
  expect((await request('PATCH', `/api/w/${ws}/agents/${a1.id}`, { chapeu: '../x' })).status).toBe(400)
  // chapéus que o app não oferece (saíram do mascote do app) dão 400, um a um
  for (const outside of ['bone', 'gorro', 'cartola', 'palha', 'festa']) {
    expect((await request('PATCH', `/api/w/${ws}/agents/${a1.id}`, { chapeu: outside })).status).toBe(400)
  }
})

test('automatic face: the least used in the workspace, never a face outside the list', () => {
  expect(automaticExpression([], () => 0)).toBe(AUTOMATIC_EXPRESSIONS[0])
  const used = AUTOMATIC_EXPRESSIONS.filter((e) => e !== 'curieux')
  expect(automaticExpression(used, () => 0.99)).toBe('curieux')
  for (let i = 0; i < 50; i++)
    expect(AUTOMATIC_EXPRESSIONS as readonly string[]).toContain(automaticExpression(['triste', 'colere']))
})

test('agent created without a face gets an automatic one; two in a row do not repeat', async () => {
  const ws = (
    await request('POST', '/api/account/signup', {
      nome: 'Lu',
      email: 'lu@x.com',
      senha: 'senha-bem-longa-1',
    })
  ).dados.workspaces[0].id
  const a = (await request('POST', `/api/w/${ws}/agents`, { nome: 'Edu' })).dados.agente
  const b = (await request('POST', `/api/w/${ws}/agents`, { nome: 'Fia' })).dados.agente
  expect(AUTOMATIC_EXPRESSIONS as readonly string[]).toContain(a.expressao)
  expect(a.expressao).not.toBe(b.expressao)
})
