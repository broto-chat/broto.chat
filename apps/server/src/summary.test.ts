import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-resumo-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
const database = new Db()
let app: ReturnType<typeof createApp>
let ws = ''
let personId = ''

beforeAll(async () => {
  app = createApp({
    disco: () => ({ livre: 50 * 1024 ** 3, total: 100 * 1024 ** 3 }),
    config: cfg,
    db: database,
    cifra: await createCipher('r'.repeat(32)),
  })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown) => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const type = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: (type.includes('json') ? await r.json() : await r.text()) as Json }
  }
}

const ana = browser()
const bia = browser()
const D1 = 'dispositivo-um'
const MIN = 60_000

describe('welcome-back summary (#293)', () => {
  test('prepares', async () => {
    const r = await ana('POST', '/api/account/signup', {
      nome: 'Ana Souza',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    expect(r.status).toBe(201)
    ws = r.dados.workspaces[0].id
    personId = r.dados.pessoa.id
    await bia('POST', '/api/account/signup', { nome: 'Bia', email: 'bia@ex.com', senha: '12345678' })
  })

  test('without a session or without a valid device, nothing', async () => {
    expect((await bia('GET', `/api/w/${ws}/summary?dispositivo=${D1}`)).status).toBeGreaterThanOrEqual(400)
    expect((await ana('GET', `/api/w/${ws}/summary?dispositivo=x`)).status).toBe(400)
    expect((await ana('POST', `/api/w/${ws}/summary/visit`, { dispositivo: '../x' })).status).toBe(400)
  })

  test('first time on the device: no summary', async () => {
    const r = await ana('GET', `/api/w/${ws}/summary?dispositivo=${D1}`)
    expect(r.dados.mostrar).toBe(false)
  })

  test('less than 30 min away: no summary, even with a new item', async () => {
    database.markVisit(ws, personId, D1, { ultimaVisita: Date.now() - 10 * MIN })
    const t = await ana('POST', `/api/w/${ws}/tasks`, { titulo: 'Revisar contrato de joao@empresa.com' })
    await ana('PATCH', `/api/w/${ws}/tasks/${t.dados.id}`, { estado: 'review' })
    expect((await ana('GET', `/api/w/${ws}/summary?dispositivo=${D1}`)).dados.mostrar).toBe(false)
  })

  test('30 min or more away and a new item: groups, with masked email', async () => {
    database.markVisit(ws, personId, D1, { ultimaVisita: Date.now() - 40 * MIN })
    const r = await ana('GET', `/api/w/${ws}/summary?dispositivo=${D1}`)
    expect(r.dados.mostrar).toBe(true)
    expect(r.dados.grupos.esperando.length).toBe(1)
    expect(r.dados.total).toBe(1)
    const text = JSON.stringify(r.dados)
    expect(text).not.toContain('joao@empresa.com')
    expect(text).toContain('j***@empresa.com')
  })

  test('another device has its own visit', async () => {
    const r = await ana('GET', `/api/w/${ws}/summary?dispositivo=outro-dispositivo`)
    expect(r.dados.mostrar).toBe(false)
  })

  test('dismissing hides the summary, leaves the Inbox intact and leaves a trail', async () => {
    const before = (await ana('GET', `/api/w/${ws}/inbox`)).dados.itens.length
    expect((await ana('POST', `/api/w/${ws}/summary/dismiss`, { dispositivo: D1 })).status).toBe(200)
    expect((await ana('GET', `/api/w/${ws}/summary?dispositivo=${D1}`)).dados.mostrar).toBe(false)
    expect((await ana('GET', `/api/w/${ws}/inbox`)).dados.itens.length).toBe(before)
    expect(database.events(ws, 20).some((e) => e.tipo === 'resumo.dispensado')).toBe(true)
  })

  test('dismissing again in under 1 min does not repeat the trail (#377)', async () => {
    const account = () => database.events(ws, 200).filter((e) => e.tipo === 'resumo.dispensado').length
    await ana('POST', `/api/w/${ws}/summary/dismiss`, { dispositivo: D1 })
    const before = account()
    for (let i = 0; i < 5; i++) await ana('POST', `/api/w/${ws}/summary/dismiss`, { dispositivo: D1 })
    expect(account()).toBe(before)
  })

  test('recording a visit updates the last visit', async () => {
    await ana('POST', `/api/w/${ws}/summary/visit`, { dispositivo: D1 })
    expect(Date.now() - (database.visit(ws, personId, D1)?.ultimaVisita ?? 0)).toBeLessThan(5000)
  })
  test('valid session from another workspace neither reads nor writes the other device (#376)', async () => {
    const eu = await bia('GET', '/api/account')
    const wsBia = eu.dados.workspaces?.[0]?.id as string | undefined
    expect(wsBia).toBeTruthy()
    expect(wsBia).not.toBe(ws)
    await ana('POST', `/api/w/${ws}/summary/visit`, { dispositivo: D1 })
    const before = database.visit(ws, personId, D1)
    const eventsBefore = database.events(ws, 100).length

    for (const path of [`/api/w/${ws}/summary/visit`, `/api/w/${ws}/summary/dismiss`]) {
      const r = await bia('POST', path, { dispositivo: D1 })
      expect([401, 403, 404]).toContain(r.status)
    }
    const read = await bia('GET', `/api/w/${ws}/summary?dispositivo=${D1}`)
    expect([401, 403, 404]).toContain(read.status)

    expect(database.visit(ws, personId, D1)).toEqual(before)
    expect(database.events(ws, 100).length).toBe(eventsBefore)
  })
})
