import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { brainOfAccount } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-first-account-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
})
const database = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

async function call(method: string, path: string, body?: unknown) {
  const r = await app.app.request(path, {
    method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const set = r.headers.get('set-cookie')
  if (set) cookie = set.split(';')[0] ?? ''
  return { status: r.status, data: JSON.parse((await r.text()) || 'null') }
}

const add = (apelido: string, provedor: string) =>
  call('POST', `/api/w/${ws}/ai-accounts`, { provedor, apelido, credencial: 'chave-de-teste-abcd1234' })

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('s'.repeat(32)) })
  const signup = await call('POST', '/api/account/signup', {
    nome: 'Dona',
    email: 'dona@first.test',
    senha: 'senha-bem-longa-1',
  })
  ws = signup.data.workspaces[0].id
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

describe('first AI account', () => {
  test('moves the agents in demo mode and leaves the ones with another AI alone', async () => {
    const other = database.createAgent(ws, {
      nome: 'Tutu',
      funcao: 'Help',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'ollama',
      modelo: 'llama3.2',
      responsavelId: database.agentByName(ws, 'Seiva')?.responsavelId ?? '',
    })
    const seiva = database.agentByName(ws, 'Seiva')
    expect(seiva?.provedor).toBe('demo')

    const r = await add('Principal', 'anthropic')
    expect(r.status).toBe(201)
    expect(r.data.agentesMovidos).toEqual([{ id: seiva?.id, nome: 'Seiva' }])
    expect(database.agent(seiva?.id ?? '')).toMatchObject({
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
    })
    expect(database.agent(other.id)).toMatchObject({ provedor: 'ollama', modelo: 'llama3.2' })
    expect(database.events(ws, 50, { tipo: 'conta_ia.agentes_ligados' })).toHaveLength(1)
  })

  test('a second account moves nobody', async () => {
    const seiva = database.agentByName(ws, 'Seiva')
    database.updateAgent(seiva?.id ?? '', { provedor: 'demo', modelo: 'demo' })
    const r = await add('Outra', 'openai')
    expect(r.data.agentesMovidos).toEqual([])
    expect(database.agent(seiva?.id ?? '')?.provedor).toBe('demo')
  })

  test('each kind of account picks its brain, and none without a known model', () => {
    expect(brainOfAccount({ provedor: 'claude-code' })).toEqual({
      provedor: 'claude-code',
      modelo: 'default',
    })
    expect(brainOfAccount({ provedor: 'ollama', modelo: 'qwen2.5' })).toEqual({
      provedor: 'ollama',
      modelo: 'qwen2.5',
    })
    expect(brainOfAccount({ provedor: 'ollama' })).toBeNull()
    expect(brainOfAccount({ provedor: 'openai', enderecoBase: 'https://models.test/v1' })).toBeNull()
  })
})
