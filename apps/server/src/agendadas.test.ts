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
const banco = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

beforeAll(async () => {
  app = createApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' }),
    db: banco,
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

const pede = (metodo: string, caminho: string, corpo?: unknown) =>
  app.app.request(`http://localhost/api/w/${ws}${caminho}`, {
    method: metodo,
    headers: { cookie, 'content-type': 'application/json' },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })

test('schedules, lists, cancels and sends on time as the person', async () => {
  const [seiva] = banco.agents(ws)
  const ana = banco.personByEmail('ana@ag.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conv = banco.createFastConversation(ws, ana.id, seiva)
  const daqui = (ms: number) => Date.now() + ms

  expect(
    (await pede('POST', `/conversations/${conv.id}/scheduled`, { texto: 'cedo', quando: daqui(5_000) }))
      .status,
  ).toBe(400)
  expect(
    (
      await pede('POST', `/conversations/${conv.id}/scheduled`, {
        texto: 'longe',
        quando: daqui(400 * 86_400_000),
      })
    ).status,
  ).toBe(400)

  const r = await pede('POST', `/conversations/${conv.id}/scheduled`, {
    texto: 'Good morning, Seiva: you can start.',
    quando: daqui(120_000),
  })
  expect(r.status).toBe(201)
  const a = (await r.json()) as ScheduledMessage & { onde: string }
  expect(a.estado).toBe('scheduled')
  expect(a.onde).toBe(seiva.nome)

  const outra = (await (
    await pede('POST', `/conversations/${conv.id}/scheduled`, {
      texto: 'vou cancelar',
      quando: daqui(180_000),
    })
  ).json()) as ScheduledMessage
  expect((await pede('DELETE', `/scheduled/${outra.id}`)).status).toBe(200)
  expect((await pede('DELETE', `/scheduled/${outra.id}`)).status).toBe(409)

  const lista = (await (await pede('GET', '/scheduled')).json()) as ScheduledMessage[]
  expect(lista.map((x) => x.estado).sort()).toEqual(['canceled', 'scheduled'])

  // o horário chega: vence e sai como mensagem da Ana, uma vez só
  banco.changeScheduled(a.id, 'scheduled', { quando: Date.now() - 1 })
  await Promise.all([app.enviaAgendadas(), app.enviaAgendadas()])
  const enviada = banco.scheduled(a.id)
  expect(enviada?.estado).toBe('sent')
  const ms = banco.messages(conv.id).filter((m) => m.texto === 'Good morning, Seiva: you can start.')
  expect(ms.length).toBe(1)
  expect(ms[0]?.autorTipo).toBe('person')
  expect(ms[0]?.autorId).toBe(ana.id)
  expect(enviada?.mensagemId).toBe(ms[0]?.id ?? '')
})

test('channel archived at send time: fails with the reason, does not send', async () => {
  const ana = banco.personByEmail('ana@ag.test')
  if (!ana) throw new Error('sem dados')
  const canal = (await (await pede('POST', '/conversations', { nome: 'avisos' })).json()) as { id: string }
  const a = (await (
    await pede('POST', `/conversations/${canal.id}/scheduled`, {
      texto: 'aviso',
      quando: Date.now() + 120_000,
    })
  ).json()) as ScheduledMessage
  banco.updateConversation(canal.id, { arquivada: true })
  banco.changeScheduled(a.id, 'scheduled', { quando: Date.now() - 1 })
  await app.enviaAgendadas()
  const depois = banco.scheduled(a.id)
  expect(depois?.estado).toBe('failed')
  expect(depois?.motivo).toContain('arquivado')
  expect(banco.messages(canal.id).some((m) => m.texto === 'aviso')).toBe(false)
})

test('thread from another conversation at send time: fails with the reason, does not send', async () => {
  const [seiva] = banco.agents(ws)
  const ana = banco.personByEmail('ana@ag.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conv = banco.createFastConversation(ws, ana.id, seiva)
  const outra = banco.createFastConversation(ws, ana.id, seiva)
  const raiz = banco.createMessage({
    conversaId: outra.id,
    threadId: null,
    autorTipo: 'person',
    autorId: ana.id,
    texto: 'raiz de outra conversa',
  })
  const a = banco.createScheduled({
    workspaceId: ws,
    conversaId: conv.id,
    threadId: raiz.id,
    pessoaId: ana.id,
    texto: 'na thread errada',
    quando: Date.now() - 1,
  })
  await app.enviaAgendadas()
  const depois = banco.scheduled(a.id)
  expect(depois?.estado).toBe('failed')
  expect(depois?.mensagemId).toBeFalsy()
  expect(banco.messages(conv.id).some((m) => m.texto === 'na thread errada')).toBe(false)
})

test('whoever left the workspace before the time: fails, does not send', async () => {
  const [seiva] = banco.agents(ws)
  const ana = banco.personByEmail('ana@ag.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Beto', email: 'beto@ag.test', senha: 'senha-bem-longa-2' }),
  })
  expect(r.status).toBeLessThan(300)
  const beto = banco.personByEmail('beto@ag.test')
  if (!beto) throw new Error('sem Beto')
  banco.addMember(ws, beto.id, 'member')
  const conv = banco.createFastConversation(ws, beto.id, seiva)
  const a = banco.createScheduled({
    workspaceId: ws,
    conversaId: conv.id,
    threadId: null,
    pessoaId: beto.id,
    texto: 'de quem saiu',
    quando: Date.now() - 1,
  })
  banco.removeMember(ws, beto.id)
  await app.enviaAgendadas()
  const depois = banco.scheduled(a.id)
  expect(depois?.estado).toBe('failed')
  expect(banco.messages(conv.id).some((m) => m.texto === 'de quem saiu')).toBe(false)
})

test('the one that did not leave goes back to the queue with retry, and can also be cancelled', async () => {
  const canal = (await (await pede('POST', '/conversations', { nome: 'retorno' })).json()) as { id: string }
  const criar = async () =>
    (await (
      await pede('POST', `/conversations/${canal.id}/scheduled`, {
        texto: 'volta',
        quando: Date.now() + 120_000,
      })
    ).json()) as ScheduledMessage
  const a = await criar()
  expect((await pede('POST', `/scheduled/${a.id}/retry`)).status).toBe(409)
  banco.changeScheduled(a.id, 'scheduled', { estado: 'failed', motivo: 'O canal foi arquivado.' })
  const r = await pede('POST', `/scheduled/${a.id}/retry`)
  expect(r.status).toBe(200)
  const depois = banco.scheduled(a.id)
  expect(depois?.estado).toBe('scheduled')
  expect(depois?.motivo).toBeNull()
  expect(depois?.quando).toBeGreaterThan(Date.now())
  const b = await criar()
  banco.changeScheduled(b.id, 'scheduled', { estado: 'failed', motivo: 'erro' })
  expect((await pede('DELETE', `/scheduled/${b.id}`)).status).toBe(200)
  expect(banco.scheduled(b.id)?.estado).toBe('canceled')
})
