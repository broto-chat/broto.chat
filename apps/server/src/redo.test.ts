import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-redo-')
const database = new Db()
let app: ReturnType<typeof createApp>

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(path, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie
    return {
      status: r.status,
      dados: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() : null,
    }
  }
}

const ana = browser()
const bia = browser()
let ws = ''
let anaId = ''
let biaId = ''
let agentId = ''

beforeAll(async () => {
  app = createApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' }),
    db: database,
    cifra: await createCipher('z'.repeat(32)),
  })
  const signup = await ana('POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@acme.com',
    senha: '12345678',
  })
  ws = signup.dados.workspaces[0].id
  anaId = signup.dados.pessoa.id
  const invite = await ana('POST', `/api/w/${ws}/invites`, { email: 'bia@acme.com' })
  biaId = (
    await bia('POST', '/api/account/signup', {
      nome: 'Bia',
      email: 'bia@acme.com',
      senha: '12345678',
      convite: invite.dados.link.split('/convite/')[1],
    })
  ).dados.pessoa.id
  agentId = database.agents(ws)[0]?.id ?? ''
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const channelWithRequest = async (name: string, author: string) => {
  const channel = database.createConversation(ws, 'channel', name, [
    { tipo: 'person', id: anaId },
    { tipo: 'person', id: biaId },
    { tipo: 'agent', id: agentId },
  ])
  database.createMessage({ conversaId: channel.id, autorTipo: 'person', autorId: author, texto: 'p' })
  await Bun.sleep(5)
  database.createMessage({ conversaId: channel.id, autorTipo: 'agent', autorId: agentId, texto: 'r' })
  return channel
}
const redo = (who: typeof ana, id: string) => who('POST', `/api/w/${ws}/conversations/${id}/redo`, {})
const runs = (conversationId: string) =>
  database.runs(ws).filter((r) => r.conversaId === conversationId).length

test('nobody redoes a request written by someone else', async () => {
  const channel = await channelWithRequest('alheio', anaId)
  expect((await redo(bia, channel.id)).status).toBe(403)
  expect(runs(channel.id)).toBe(0)
  expect((await redo(ana, channel.id)).status).toBe(201)
})

test('an archived channel does not redo', async () => {
  const channel = await channelWithRequest('arquivado', anaId)
  await ana('PATCH', `/api/w/${ws}/conversations/${channel.id}`, { arquivada: true })
  expect((await redo(ana, channel.id)).status).toBe(409)
  expect(runs(channel.id)).toBe(0)
})

test('who can no longer talk to the agent does not redo', async () => {
  const channel = await channelWithRequest('sem-acesso', biaId)
  database.updateAgent(agentId, { quemFala: { todos: false, cargos: [], pessoas: [anaId] } })
  expect((await redo(bia, channel.id)).status).toBe(403)
  expect(runs(channel.id)).toBe(0)
})
