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
const pede = async (
  metodo: string,
  caminho: string,
  corpo?: unknown,
): Promise<{ status: number; dados: Json }> => {
  const r = await app.app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { status: r.status, dados: await r.json().catch(() => null) }
}

describe('Notch quick chat (#783, ADR 0049)', () => {
  test('the server finds or creates just one, marked, and the notch message goes to the trail without the text', async () => {
    const r = await pede('POST', '/api/account/signup', {
      nome: 'Ana',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const antes = (await pede('GET', `/api/w/${ws}`)).dados.conversas.length

    const a = await pede('POST', `/api/w/${ws}/quick-conversation`)
    expect(a.status).toBe(201)
    expect(a.dados.rapida).toBe(true)
    expect(a.dados.nome).toBe('Quick chat')
    const b = await pede('POST', `/api/w/${ws}/quick-conversation`)
    expect(b.status).toBe(200)
    expect(b.dados.id).toBe(a.dados.id)
    expect((await pede('GET', `/api/w/${ws}`)).dados.conversas.length).toBe(antes + 1)

    // a direta de sempre com a Seiva não vira a rápida
    const direta = (await pede('GET', `/api/w/${ws}`)).dados.conversas.find(
      (c: { id: string; tipo: string }) => c.tipo === 'direct' && c.id !== a.dados.id,
    )
    expect(direta.rapida).toBeUndefined()

    const m = await pede('POST', `/api/w/${ws}/conversations/${a.dados.id}/messages`, {
      texto: 'marca a reunião de amanhã',
      onde: 'notch',
    })
    expect(m.status).toBe(201)
    const rastro = JSON.stringify((await pede('GET', `/api/w/${ws}/audit`)).dados)
    expect(rastro).toContain('conversa.mensagem_do_notch')
    expect(rastro).not.toContain('marca a reunião')

    const ruim = await pede('POST', `/api/w/${ws}/conversations/${a.dados.id}/messages`, {
      texto: 'oi',
      onde: 'phone',
    })
    expect(ruim.status).toBe(400)
  })

  test('another person does not see Ana quick one and has their own', async () => {
    const ana = cookie
    const r = await pede('POST', '/api/account/signup', {
      nome: 'Bia',
      email: 'bia@ex.com',
      senha: '12345678',
    })
    const wsBia = r.dados.workspaces[0].id
    const x = await pede('POST', `/api/w/${wsBia}/quick-conversation`)
    expect(x.status).toBe(201)
    cookie = ana
    const y = await pede('POST', `/api/w/${ws}/quick-conversation`)
    expect(y.dados.id).not.toBe(x.dados.id)
  })
})
