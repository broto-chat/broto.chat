import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-rapida-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

beforeAll(async () => {
  app = createApp({ config: cfg, db: new Db(), cifra: await createCipher('x'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste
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
  return { status: r.status, dados: await r.json().catch(() => null) }
}

describe('Notch quick chat (#783, ADR 0049)', () => {
  test('the server finds or creates just one, marked, and the notch message goes to the trail without the text', async () => {
    const r = await request('POST', '/api/account/signup', {
      nome: 'Ana',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const before = (await request('GET', `/api/w/${ws}`)).dados.conversas.length

    const a = await request('POST', `/api/w/${ws}/quick-conversation`)
    expect(a.status).toBe(201)
    expect(a.dados.rapida).toBe(true)
    expect(a.dados.nome).toBe('Quick chat')
    const b = await request('POST', `/api/w/${ws}/quick-conversation`)
    expect(b.status).toBe(200)
    expect(b.dados.id).toBe(a.dados.id)
    expect((await request('GET', `/api/w/${ws}`)).dados.conversas.length).toBe(before + 1)

    // a direta de sempre com a Seiva não vira a rápida
    const direct = (await request('GET', `/api/w/${ws}`)).dados.conversas.find(
      (c: { id: string; tipo: string }) => c.tipo === 'direct' && c.id !== a.dados.id,
    )
    expect(direct.rapida).toBeUndefined()

    const m = await request('POST', `/api/w/${ws}/conversations/${a.dados.id}/messages`, {
      texto: 'marca a reunião de amanhã',
      onde: 'notch',
    })
    expect(m.status).toBe(201)
    const trace = JSON.stringify((await request('GET', `/api/w/${ws}/audit`)).dados)
    expect(trace).toContain('conversa.mensagem_do_notch')
    expect(trace).not.toContain('marca a reunião')

    const bad = await request('POST', `/api/w/${ws}/conversations/${a.dados.id}/messages`, {
      texto: 'oi',
      onde: 'phone',
    })
    expect(bad.status).toBe(400)
  })

  test('another person does not see Ana quick one and has their own', async () => {
    const ana = cookie
    const r = await request('POST', '/api/account/signup', {
      nome: 'Bia',
      email: 'bia@ex.com',
      senha: '12345678',
    })
    const wsBia = r.dados.workspaces[0].id
    const x = await request('POST', `/api/w/${wsBia}/quick-conversation`)
    expect(x.status).toBe(201)
    cookie = ana
    const y = await request('POST', `/api/w/${ws}/quick-conversation`)
    expect(y.dados.id).not.toBe(x.dados.id)
  })
})
