import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = pastaTemporaria('broto-resumo-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
const banco = new Banco()
let app: ReturnType<typeof criaApp>
let ws = ''
let pessoaId = ''

beforeAll(async () => {
  app = criaApp({
    disco: () => ({ livre: 50 * 1024 ** 3, total: 100 * 1024 ** 3 }),
    config: cfg,
    db: banco,
    cifra: await criaCifra('r'.repeat(32)),
  })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const navegador = () => {
  let cookie = ''
  return async (metodo: string, caminho: string, corpo?: unknown) => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: (tipo.includes('json') ? await r.json() : await r.text()) as Json }
  }
}

const ana = navegador()
const bia = navegador()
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
    pessoaId = r.dados.pessoa.id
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
    banco.marcaVisita(ws, pessoaId, D1, { ultimaVisita: Date.now() - 10 * MIN })
    const t = await ana('POST', `/api/w/${ws}/tasks`, { titulo: 'Revisar contrato de joao@empresa.com' })
    await ana('PATCH', `/api/w/${ws}/tasks/${t.dados.id}`, { estado: 'review' })
    expect((await ana('GET', `/api/w/${ws}/summary?dispositivo=${D1}`)).dados.mostrar).toBe(false)
  })

  test('30 min or more away and a new item: groups, with masked email', async () => {
    banco.marcaVisita(ws, pessoaId, D1, { ultimaVisita: Date.now() - 40 * MIN })
    const r = await ana('GET', `/api/w/${ws}/summary?dispositivo=${D1}`)
    expect(r.dados.mostrar).toBe(true)
    expect(r.dados.grupos.esperando.length).toBe(1)
    expect(r.dados.total).toBe(1)
    const texto = JSON.stringify(r.dados)
    expect(texto).not.toContain('joao@empresa.com')
    expect(texto).toContain('j***@empresa.com')
  })

  test('another device has its own visit', async () => {
    const r = await ana('GET', `/api/w/${ws}/summary?dispositivo=outro-dispositivo`)
    expect(r.dados.mostrar).toBe(false)
  })

  test('dismissing hides the summary, leaves the Inbox intact and leaves a trail', async () => {
    const antes = (await ana('GET', `/api/w/${ws}/inbox`)).dados.itens.length
    expect((await ana('POST', `/api/w/${ws}/summary/dismiss`, { dispositivo: D1 })).status).toBe(200)
    expect((await ana('GET', `/api/w/${ws}/summary?dispositivo=${D1}`)).dados.mostrar).toBe(false)
    expect((await ana('GET', `/api/w/${ws}/inbox`)).dados.itens.length).toBe(antes)
    expect(banco.eventos(ws, 20).some((e) => e.tipo === 'resumo.dispensado')).toBe(true)
  })

  test('dismissing again in under 1 min does not repeat the trail (#377)', async () => {
    const conta = () => banco.eventos(ws, 200).filter((e) => e.tipo === 'resumo.dispensado').length
    await ana('POST', `/api/w/${ws}/summary/dismiss`, { dispositivo: D1 })
    const antes = conta()
    for (let i = 0; i < 5; i++) await ana('POST', `/api/w/${ws}/summary/dismiss`, { dispositivo: D1 })
    expect(conta()).toBe(antes)
  })

  test('recording a visit updates the last visit', async () => {
    await ana('POST', `/api/w/${ws}/summary/visit`, { dispositivo: D1 })
    expect(Date.now() - (banco.visita(ws, pessoaId, D1)?.ultimaVisita ?? 0)).toBeLessThan(5000)
  })
  test('valid session from another workspace neither reads nor writes the other device (#376)', async () => {
    const eu = await bia('GET', '/api/account')
    const wsBia = eu.dados.workspaces?.[0]?.id as string | undefined
    expect(wsBia).toBeTruthy()
    expect(wsBia).not.toBe(ws)
    await ana('POST', `/api/w/${ws}/summary/visit`, { dispositivo: D1 })
    const antes = banco.visita(ws, pessoaId, D1)
    const eventosAntes = banco.eventos(ws, 100).length

    for (const caminho of [`/api/w/${ws}/summary/visit`, `/api/w/${ws}/summary/dismiss`]) {
      const r = await bia('POST', caminho, { dispositivo: D1 })
      expect([401, 403, 404]).toContain(r.status)
    }
    const lido = await bia('GET', `/api/w/${ws}/summary?dispositivo=${D1}`)
    expect([401, 403, 404]).toContain(lido.status)

    expect(banco.visita(ws, pessoaId, D1)).toEqual(antes)
    expect(banco.eventos(ws, 100).length).toBe(eventosAntes)
  })
})
