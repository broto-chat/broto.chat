import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-autonomia-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown): Promise<{ status: number; dados: Json }> => {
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
}

const eu = browser()
let ws = ''

describe('autonomy', () => {
  test('workspace, department and agent; only whoever has the permission changes', async () => {
    const r = await eu('POST', '/api/account/signup', {
      nome: 'Rita',
      email: 'rita@au.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const aj = await eu('PATCH', `/api/w/${ws}`, {
      ajustes: {
        autonomia: {
          modo: 'autonomo',
          teto: 'arriscado',
          regras: [{ alvo: 'cat:dinheiro', decisao: 'negar' }],
          temporario: null,
          expiraEm: 60,
        },
      },
    })
    expect(aj.status).toBe(200)
    const agentEntry = await eu('POST', `/api/w/${ws}/agents`, {
      nome: 'Rui',
      funcao: 'Financeiro',
      provedor: 'demo',
      modelo: 'demo',
    })
    expect(agentEntry.status).toBe(201)
    const changed = await eu('PATCH', `/api/w/${ws}/agents/${agentEntry.dados.agente.id}`, {
      autonomia: {
        modo: 'tudo',
        regras: [{ alvo: 'ferramenta:rodar_comando', decisao: 'permitir' }],
        temporario: null,
      },
    })
    expect(changed.status, JSON.stringify(changed.dados)).toBe(200)
    expect(changed.dados.autonomia.modo).toBe('tudo')
    const bad = await eu('PATCH', `/api/w/${ws}/agents/${agentEntry.dados.agente.id}`, {
      autonomia: {
        modo: 'tudo',
        regras: [{ alvo: 'qualquer coisa', decisao: 'permitir' }],
        temporario: null,
      },
    })
    expect(bad.status).toBe(400)
    const st = await eu('POST', `/api/w/${ws}/departments`, { nome: 'Financeiro' })
    const s2 = await eu('PATCH', `/api/w/${ws}/departments/${st.dados.id}`, {
      autonomia: { modo: 'escrita', regras: [], temporario: null },
    })
    expect(s2.dados.autonomia.modo).toBe('escrita')

    // um membro sem a permissão não muda a autonomia de um agente nem de um setor
    const cv = await eu('POST', `/api/w/${ws}/invites`, { email: 'beto@au.com' })
    const token = String(cv.dados.link ?? cv.dados.url ?? '').split('/convite/')[1] ?? cv.dados.token
    const beto = browser()
    await beto('POST', '/api/account/signup', { nome: 'Beto', email: 'beto@au.com', senha: '12345678' })
    await beto('POST', `/api/invite/${token}/accept`)
    const my = await beto('POST', `/api/w/${ws}/agents`, {
      nome: 'Bia',
      funcao: 'QA',
      provedor: 'demo',
      modelo: 'demo',
    })
    expect(my.status).toBe(201)
    const negado = await beto('PATCH', `/api/w/${ws}/agents/${my.dados.agente.id}`, {
      autonomia: { modo: 'autonomo', regras: [], temporario: null },
    })
    expect(negado.status).toBe(403)
    const can = await beto('PATCH', `/api/w/${ws}/agents/${my.dados.agente.id}`, { funcao: 'Testes' })
    expect(can.status).toBe(200)
  })

  test('requests between agents show up and can be cancelled', async () => {
    const l = await eu('GET', `/api/w/${ws}/delegations`)
    expect(l.status).toBe(200)
    expect(Array.isArray(l.dados)).toBe(true)
    const not = await eu('POST', `/api/w/${ws}/delegations/nao-existe/cancel`)
    expect(not.status).toBe(404)
  })
})
