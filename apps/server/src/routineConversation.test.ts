import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-routine-conversation-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
})
let app: ReturnType<typeof createApp>
let database: Db

beforeEach(async () => {
  database = new Db()
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)) })
})
afterEach(() => app.encerra())
afterAll(() => rmSync(dir, { recursive: true, force: true }))

// biome-ignore lint/suspicious/noExplicitAny: test responses, checked with expect
type Json = any

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown): Promise<Json> => {
    const r = await app.app.request(path, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return r.json()
  }
}

const later = () => Date.now() + 3 * 86_400_000

async function team(tag: string) {
  const ana = browser()
  const bia = browser()
  const ws: string = (
    await ana('POST', '/api/account/signup', { nome: 'Ana', email: `ana@${tag}.com`, senha: '12345678' })
  ).workspaces[0].id
  const anaId = database.members(ws)[0]?.id as string
  const invite = await ana('POST', `/api/w/${ws}/invites`, { email: `bia@${tag}.com` })
  const biaId: string = (
    await bia('POST', '/api/account/signup', {
      nome: 'Bia',
      email: `bia@${tag}.com`,
      senha: '12345678',
      convite: invite.link.split('/convite/')[1],
    })
  ).pessoa.id
  const agentOf = (responsibleId: string) =>
    database.createAgent(ws, {
      nome: 'Otto',
      funcao: 'Financeiro',
      cor: 'verde',
      instrucoes: '',
      provedor: 'ollama',
      modelo: 'x',
      responsavelId: responsibleId,
    })
  const shared = agentOf(anaId)
  const hers = agentOf(biaId)
  const base = `/api/w/${ws}/routines`
  const fields = { nome: 'Fechamento', quando: '0 9 * * *', instrucao: 'Feche o caixa' }

  const destinations = (routineId: string) =>
    database
      .inputEvents(ws, { limite: 500 })
      .filter((e) => e.rotinaId === routineId)
      .map((e) => e.conversaId)
  const direct = (personId: string, agentId: string) =>
    database.directWithAgent(ws, personId, agentId)?.id ?? 'none'
  const fire = async (url: string) => {
    await browser()('POST', new URL(url).pathname, { texto: 'oi' })
  }

  return { ana, bia, anaId, biaId, shared, hers, base, fields, ws, destinations, direct, fire }
}

test('a member routine with no chosen conversation uses their own, by time and by link', async () => {
  const t = await team('own')
  const timed = await t.bia('POST', t.base, { ...t.fields, agenteId: t.shared.id })
  const hook = await t.bia('POST', t.base, { ...t.fields, agenteId: t.shared.id, gatilho: 'webhook' })

  app.motor.verifyRoutines(later())
  await t.fire(hook.url)

  const hersDirect = t.direct(t.biaId, t.shared.id)
  expect(t.destinations(timed.id)).toEqual([hersDirect])
  expect(t.destinations(hook.id)).toEqual([hersDirect])
  expect(t.direct(t.anaId, t.shared.id)).toBe('none')
})

test('a routine saved earlier without a conversation follows the same rule untouched', async () => {
  const t = await team('saved')
  const saved = database.createRoutine({
    workspaceId: t.ws,
    agenteId: t.shared.id,
    conversaId: null,
    limitedTo: t.biaId,
    nome: 'Antiga',
    quando: '0 9 * * *',
    instrucao: 'Feche o caixa',
    proximaEm: Date.now(),
  })

  app.motor.verifyRoutines(later())

  expect(t.destinations(saved.id)).toEqual([t.direct(t.biaId, t.shared.id)])
})

test('a routine with no limit still uses the conversation of who answers for the agent', async () => {
  const t = await team('unlimited')
  const timed = await t.ana('POST', t.base, { ...t.fields, agenteId: t.hers.id })

  app.motor.verifyRoutines(later())

  expect(database.routine(timed.id)?.limitedTo ?? null).toBeNull()
  expect(t.destinations(timed.id)).toEqual([t.direct(t.biaId, t.hers.id)])
})

test('a member routine leaves a chosen conversation they are no longer part of', async () => {
  const t = await team('left')
  const channel = database.createConversation(t.ws, 'channel', 'caixa', [
    { tipo: 'person', id: t.anaId },
    { tipo: 'person', id: t.biaId },
    { tipo: 'agent', id: t.shared.id },
  ])
  const hook = await t.bia('POST', t.base, {
    ...t.fields,
    agenteId: t.shared.id,
    gatilho: 'webhook',
    conversaId: channel.id,
  })
  await t.fire(hook.url)
  expect(t.destinations(hook.id)).toEqual([channel.id])

  database.sql
    .query('DELETE FROM participants WHERE conversation_id = ? AND ref_id = ?')
    .run(channel.id, t.biaId)
  await t.fire(hook.url)

  expect(t.destinations(hook.id).filter((id) => id !== channel.id)).toEqual([t.direct(t.biaId, t.shared.id)])
})
