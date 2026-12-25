/** Mensagens agendadas: agendar, cancelar, enviar no horário como a pessoa, e falhar com motivo. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import type { ScheduledMessage } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-agendadas-')
const database = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

beforeAll(async () => {
  app = createApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' }),
    db: database,
    cifra: await createCipher('a'.repeat(32)),
  })
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@ag.test', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const request = (method: string, path: string, body?: unknown) =>
  app.app.request(`http://localhost/api/w/${ws}${path}`, {
    method: method,
    headers: { cookie, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })

test('schedules, lists, cancels and sends on time as the person', async () => {
  const [seiva] = database.agents(ws)
  const ana = database.personByEmail('ana@ag.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conversation = database.createFastConversation(ws, ana.id, seiva)
  const fromHere = (ms: number) => Date.now() + ms

  expect(
    (
      await request('POST', `/conversations/${conversation.id}/scheduled`, {
        texto: 'cedo',
        quando: fromHere(5_000),
      })
    ).status,
  ).toBe(400)
  expect(
    (
      await request('POST', `/conversations/${conversation.id}/scheduled`, {
        texto: 'longe',
        quando: fromHere(400 * 86_400_000),
      })
    ).status,
  ).toBe(400)

  const r = await request('POST', `/conversations/${conversation.id}/scheduled`, {
    texto: 'Good morning, Seiva: you can start.',
    quando: fromHere(120_000),
  })
  expect(r.status).toBe(201)
  const a = (await r.json()) as ScheduledMessage & { onde: string }
  expect(a.estado).toBe('scheduled')
  expect(a.onde).toBe(seiva.nome)

  const other = (await (
    await request('POST', `/conversations/${conversation.id}/scheduled`, {
      texto: 'vou cancelar',
      quando: fromHere(180_000),
    })
  ).json()) as ScheduledMessage
  expect((await request('DELETE', `/scheduled/${other.id}`)).status).toBe(200)
  expect((await request('DELETE', `/scheduled/${other.id}`)).status).toBe(409)
  expect((await request('POST', `/scheduled/${other.id}/restore`)).status).toBe(200)
  expect(database.scheduled(other.id)?.estado).toBe('scheduled')
  expect((await request('POST', `/scheduled/${other.id}/restore`)).status).toBe(409)
  database.changeScheduled(other.id, 'scheduled', { estado: 'failed', motivo: 'no channel' })
  await request('DELETE', `/scheduled/${other.id}`)
  await request('POST', `/scheduled/${other.id}/restore`)
  expect(database.scheduled(other.id)?.estado).toBe('failed')
  database.changeScheduled(other.id, 'failed', { estado: 'canceled' })

  const list = (await (await request('GET', '/scheduled')).json()) as ScheduledMessage[]
  expect(list.map((x) => x.estado).sort()).toEqual(['canceled', 'scheduled'])

  // o horário chega: vence e sai como mensagem da Ana, uma vez só
  database.changeScheduled(a.id, 'scheduled', { quando: Date.now() - 1 })
  await Promise.all([app.enviaAgendadas(), app.enviaAgendadas()])
  const sent = database.scheduled(a.id)
  expect(sent?.estado).toBe('sent')
  const ms = database
    .messages(conversation.id)
    .filter((m) => m.texto === 'Good morning, Seiva: you can start.')
  expect(ms.length).toBe(1)
  expect(ms[0]?.autorTipo).toBe('person')
  expect(ms[0]?.autorId).toBe(ana.id)
  expect(sent?.mensagemId).toBe(ms[0]?.id ?? '')
})

test('channel archived at send time: fails with the reason, does not send', async () => {
  const ana = database.personByEmail('ana@ag.test')
  if (!ana) throw new Error('sem dados')
  const channel = (await (await request('POST', '/conversations', { nome: 'avisos' })).json()) as {
    id: string
  }
  const a = (await (
    await request('POST', `/conversations/${channel.id}/scheduled`, {
      texto: 'aviso',
      quando: Date.now() + 120_000,
    })
  ).json()) as ScheduledMessage
  database.updateConversation(channel.id, { arquivada: true })
  database.changeScheduled(a.id, 'scheduled', { quando: Date.now() - 1 })
  await app.enviaAgendadas()
  const after = database.scheduled(a.id)
  expect(after?.estado).toBe('failed')
  expect(after?.motivo).toContain('arquivado')
  expect(database.messages(channel.id).some((m) => m.texto === 'aviso')).toBe(false)
})

test('thread from another conversation at send time: fails with the reason, does not send', async () => {
  const [seiva] = database.agents(ws)
  const ana = database.personByEmail('ana@ag.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conversation = database.createFastConversation(ws, ana.id, seiva)
  const other = database.createFastConversation(ws, ana.id, seiva)
  const root = database.createMessage({
    conversaId: other.id,
    threadId: null,
    autorTipo: 'person',
    autorId: ana.id,
    texto: 'raiz de outra conversa',
  })
  const a = database.createScheduled({
    workspaceId: ws,
    conversaId: conversation.id,
    threadId: root.id,
    pessoaId: ana.id,
    texto: 'na thread errada',
    quando: Date.now() - 1,
  })
  await app.enviaAgendadas()
  const after = database.scheduled(a.id)
  expect(after?.estado).toBe('failed')
  expect(after?.mensagemId).toBeFalsy()
  expect(database.messages(conversation.id).some((m) => m.texto === 'na thread errada')).toBe(false)
})

test('whoever left the workspace before the time: fails, does not send', async () => {
  const [seiva] = database.agents(ws)
  const ana = database.personByEmail('ana@ag.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Beto', email: 'beto@ag.test', senha: 'senha-bem-longa-2' }),
  })
  expect(r.status).toBeLessThan(300)
  const beto = database.personByEmail('beto@ag.test')
  if (!beto) throw new Error('sem Beto')
  database.addMember(ws, beto.id, 'member')
  const conversation = database.createFastConversation(ws, beto.id, seiva)
  const a = database.createScheduled({
    workspaceId: ws,
    conversaId: conversation.id,
    threadId: null,
    pessoaId: beto.id,
    texto: 'de quem saiu',
    quando: Date.now() - 1,
  })
  database.removeMember(ws, beto.id)
  await app.enviaAgendadas()
  const after = database.scheduled(a.id)
  expect(after?.estado).toBe('failed')
  expect(database.messages(conversation.id).some((m) => m.texto === 'de quem saiu')).toBe(false)
})

test('the one that did not leave goes back to the queue with retry, and can also be cancelled', async () => {
  const channel = (await (await request('POST', '/conversations', { nome: 'retorno' })).json()) as {
    id: string
  }
  const create = async () =>
    (await (
      await request('POST', `/conversations/${channel.id}/scheduled`, {
        texto: 'volta',
        quando: Date.now() + 120_000,
      })
    ).json()) as ScheduledMessage
  const a = await create()
  expect((await request('POST', `/scheduled/${a.id}/retry`)).status).toBe(409)
  database.changeScheduled(a.id, 'scheduled', { estado: 'failed', motivo: 'O canal foi arquivado.' })
  const r = await request('POST', `/scheduled/${a.id}/retry`)
  expect(r.status).toBe(200)
  const after = database.scheduled(a.id)
  expect(after?.estado).toBe('scheduled')
  expect(after?.motivo).toBeNull()
  expect(after?.quando).toBeGreaterThan(Date.now())
  const b = await create()
  database.changeScheduled(b.id, 'scheduled', { estado: 'failed', motivo: 'erro' })
  expect((await request('DELETE', `/scheduled/${b.id}`)).status).toBe(200)
  expect(database.scheduled(b.id)?.estado).toBe('canceled')
})
