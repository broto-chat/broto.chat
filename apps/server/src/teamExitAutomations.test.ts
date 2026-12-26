import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { aplicaItem, brake } from '@broto/engine'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { hashOfToken } from './auth'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-team-exit-')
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
  return async (method: string, path: string, body?: unknown): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(path, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return {
      status: r.status,
      dados: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() : null,
    }
  }
}

const later = () => Date.now() + 3 * 86_400_000
const received = (ws: string, routineId: string) =>
  database.inputEvents(ws, { limite: 500 }).filter((e) => e.rotinaId === routineId)

async function team(tag: string) {
  const ana = browser()
  const bia = browser()
  const ws: string = (
    await ana('POST', '/api/account/signup', { nome: 'Ana', email: `ana@${tag}.com`, senha: '12345678' })
  ).dados.workspaces[0].id
  const anaId = database.members(ws)[0]?.id as string
  const invite = await ana('POST', `/api/w/${ws}/invites`, { email: `bia@${tag}.com` })
  const biaId: string = (
    await bia('POST', '/api/account/signup', {
      nome: 'Bia',
      email: `bia@${tag}.com`,
      senha: '12345678',
      convite: invite.dados.link.split('/convite/')[1],
    })
  ).dados.pessoa.id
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

  const conversation = database.createConversation(
    ws,
    'direct',
    'Otto',
    [
      { tipo: 'person', id: biaId },
      { tipo: 'agent', id: shared.id },
    ],
    { agenteId: shared.id },
  )
  const own = (await bia('POST', base, { ...fields, agenteId: shared.id, conversaId: conversation.id })).dados
  const ownHook = (await bia('POST', base, { ...fields, agenteId: shared.id, gatilho: 'webhook' })).dados
  const onHers = (await ana('POST', base, { ...fields, agenteId: hers.id, gatilho: 'webhook' })).dados
  const kept = (await ana('POST', base, { ...fields, agenteId: shared.id, gatilho: 'webhook' })).dados

  const watcher = database.createWatcher({
    workspaceId: ws,
    agenteId: shared.id,
    conversaId: conversation.id,
    threadId: null,
    pessoaId: biaId,
    tipo: 'hook',
    alvo: { repeat: true, chamadas: 0 },
    motivo: 'avisar',
    proximaEm: later() * 2,
    expiraEm: later() * 2,
    tokenHash: hashOfToken(`hook-${tag}`),
  })

  const trigger = async (url: string) =>
    (await browser()('POST', new URL(url).pathname, { texto: 'oi' })).status
  const expectStopped = async () => {
    for (const r of [own, ownHook, onHers]) {
      expect(database.routine(r.id)?.ativa).toBe(false)
      expect(database.routine(r.id)?.stoppedAt).toBeGreaterThan(0)
    }
    expect(database.routine(own.id)?.conversaId).toBeNull()
    app.motor.verifyRoutines(later())
    expect(received(ws, own.id)).toHaveLength(0)
    expect(await trigger(ownHook.url)).toBe(404)
    expect(await trigger(onHers.url)).toBe(404)
    expect((await browser()('POST', `/api/hook/hook-${tag}`, {})).status).toBe(404)
    expect(database.watcher(watcher.id)?.estado).toBe('canceled')
    expect(database.routine(kept.id)?.ativa).toBe(true)
    expect(await trigger(kept.url)).toBe(202)
  }
  return {
    ana,
    bia,
    ws,
    anaId,
    biaId,
    shared,
    hers,
    conversation,
    base,
    fields,
    own,
    ownHook,
    onHers,
    kept,
    watcher,
    trigger,
    expectStopped,
  }
}

test('removing someone on the team screen stops what runs in their name', async () => {
  const t = await team('screen')
  expect((await t.ana('DELETE', `/api/w/${t.ws}/members/${t.biaId}`)).status).toBe(200)
  await t.expectStopped()
})

test('deleting the own account stops it too', async () => {
  const t = await team('account')
  expect((await t.bia('DELETE', '/api/account', { senha: '12345678', confirma: true })).status).toBe(200)
  await t.expectStopped()
})

test('removal through the management tool stops it too', async () => {
  const t = await team('tool')
  const ws = database.workspace(t.ws)
  if (!ws) throw new Error('no workspace')
  aplicaItem(
    database,
    ws,
    { tipo: 'remover_pessoa', pessoaId: t.biaId, alvo: 'Bia' },
    { tipo: 'person', id: t.anaId, emNomeDe: t.anaId },
    () => {},
  )
  await t.expectStopped()
})

test('deactivation by the identity provider stops it too', async () => {
  const t = await team('provider')
  const token = (await t.ana('POST', `/api/w/${t.ws}/scim/token`)).dados.token
  const sso = (await t.ana('GET', `/api/w/${t.ws}`)).dados.workspace.ajustes.sso
  await t.ana('PATCH', `/api/w/${t.ws}`, {
    ajustes: { sso: { ...sso, scim: true, dominios: ['provider.com'] } },
  })
  const r = await app.app.request(`/scim/v2/${t.ws}/Users/${t.biaId}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token}` },
  })
  expect(r.status).toBe(204)
  await t.expectStopped()
})

test('a membership lost before this rule also keeps automations from running', async () => {
  const t = await team('earlier')
  database.sql.query('DELETE FROM members WHERE workspace_id = ? AND person_id = ?').run(t.ws, t.biaId)
  app.motor.verifyRoutines(later())
  expect(received(t.ws, t.own.id)).toHaveLength(0)
  expect(await t.trigger(t.ownHook.url)).toBe(404)
  expect(await t.trigger(t.onHers.url)).toBe(404)
  expect((await browser()('POST', '/api/hook/hook-earlier', {})).status).toBe(404)
  expect(database.watcher(t.watcher.id)?.estado).toBe('canceled')
  expect(database.routine(t.ownHook.id)?.stoppedAt).toBeGreaterThan(0)
  expect(database.routine(t.own.id)?.conversaId).toBeNull()
})

test('who manages turns a stopped routine back on, under their own name and with a new address', async () => {
  const t = await team('resume')
  const invite = await t.ana('POST', `/api/w/${t.ws}/invites`, { email: 'caio@resume.com' })
  const caio = browser()
  await caio('POST', '/api/account/signup', {
    nome: 'Caio',
    email: 'caio@resume.com',
    senha: '12345678',
    convite: invite.dados.link.split('/convite/')[1],
  })
  await t.ana('DELETE', `/api/w/${t.ws}/members/${t.biaId}`)
  database.updateRoutine(t.onHers.id, { trustedSource: true })

  for (const [method, path, body] of [
    ['PATCH', `${t.base}/${t.onHers.id}`, { ativa: true }],
    ['POST', `${t.base}/${t.onHers.id}/new-url`, undefined],
    ['POST', `${t.base}/${t.onHers.id}/run`, undefined],
    ['POST', `${t.base}/${t.onHers.id}/trust`, { trusted: true }],
    ['DELETE', `${t.base}/${t.onHers.id}`, undefined],
  ] as const)
    expect((await caio(method, path, body)).status).toBe(403)
  expect((await t.ana('POST', `${t.base}/${t.onHers.id}/run`)).status).toBe(409)

  expect((await t.ana('PATCH', `${t.base}/${t.onHers.id}`, { ativa: true })).status).toBe(200)
  const resumed = database.routine(t.onHers.id)
  expect(resumed?.limitedTo).toBe(t.anaId)
  expect(resumed?.stoppedAt).toBeUndefined()
  expect(resumed?.trustedSource).toBeUndefined()
  expect(resumed?.temEndereco).toBe(false)
  expect(await t.trigger(t.onHers.url)).toBe(404)
  const fresh = await t.ana('POST', `${t.base}/${t.onHers.id}/new-url`)
  expect(await t.trigger(fresh.dados.url)).toBe(202)

  const created = (await t.ana('POST', t.base, { ...t.fields, agenteId: t.hers.id, gatilho: 'webhook' }))
    .dados
  expect(database.routine(created.id)?.limitedTo).toBe(t.anaId)
  expect(await t.trigger(created.url)).toBe(202)
  expect(received(t.ws, created.id).map((e) => e.pessoaId)).toEqual([t.anaId])
})

test('an address made by who left stops working, whoever the routine runs as', async () => {
  const t = await team('address')
  await t.ana('PATCH', `/api/w/${t.ws}/members/${t.biaId}`, { cargo: 'admin' })
  const theirs = (await t.bia('POST', `${t.base}/${t.kept.id}/new-url`)).dados
  expect(database.routine(t.kept.id)?.limitedTo).toBeUndefined()
  expect(await t.trigger(theirs.url)).toBe(202)
  await t.ana('DELETE', `/api/w/${t.ws}/members/${t.biaId}`)

  expect(await t.trigger(theirs.url)).toBe(404)
  expect(database.routine(t.kept.id)?.stoppedAt).toBeGreaterThan(0)
})

test('who makes a new address without managing the team becomes who the routine runs as', async () => {
  const t = await team('narrow')
  const role = database.createTeamRole(t.ws, {
    nome: 'Editor',
    cor: 'verde',
    descricao: '',
    permissoes: ['agentes.editar'],
  })
  database.changeMemberRoles(t.ws, t.biaId, [role.id])
  database.updateRoutine(t.kept.id, { trustedSource: true })
  const theirs = (await t.bia('POST', `${t.base}/${t.kept.id}/new-url`)).dados
  expect(database.routine(t.kept.id)?.limitedTo).toBe(t.biaId)
  expect(database.routine(t.kept.id)?.trustedSource).toBeUndefined()
  await t.ana('DELETE', `/api/w/${t.ws}/members/${t.biaId}`)
  expect(await t.trigger(theirs.url)).toBe(404)
})

test('work already queued in the name of who left does not run', async () => {
  const t = await team('queued')
  expect((await t.bia('POST', `${t.base}/${t.own.id}/run`)).status).toBe(200)
  await t.ana('DELETE', `/api/w/${t.ws}/members/${t.biaId}`)
  app.motor.stopDeparted()

  expect(received(t.ws, t.own.id).map((e) => e.estado)).not.toContain('pending')
  const open = database.runs(t.ws, { estados: ['queued', 'running', 'waiting'], limite: 500 })
  expect(open.filter((r) => r.pessoaId === t.biaId)).toEqual([])
})

test('a process watch of who left ends its process and frees the heavy slot', async () => {
  const t = await team('process')
  const slot = `p-${t.biaId}`
  expect(brake.attempt(slot, slot, 'Otto', 'bun test')).toBe(true)
  const watch = database.createWatcher({
    workspaceId: t.ws,
    agenteId: t.shared.id,
    conversaId: null,
    threadId: null,
    pessoaId: t.biaId,
    tipo: 'process',
    alvo: { processo: slot, nome: 'build' },
    motivo: 'the process build finishes',
    proximaEm: later() * 2,
    expiraEm: later() * 2,
  })
  await t.ana('DELETE', `/api/w/${t.ws}/members/${t.biaId}`)
  await app.motor.verifyWatchers()

  expect(database.watcher(watch.id)?.alvo.ended).toBe(true)
  expect(brake.whoUse(slot)).toEqual([])
})

test('who manages lists stopped watches and turns them on or discards them', async () => {
  const t = await team('watches')
  const base = `/api/w/${t.ws}/watchers`
  await t.ana('DELETE', `/api/w/${t.ws}/members/${t.biaId}`)

  const listed = (await t.ana('GET', `${base}/stopped`)).dados
  expect(listed.map((w: Json) => w.id)).toEqual([t.watcher.id])
  expect(JSON.stringify(listed)).not.toContain('token')
  const resumed = await t.ana('POST', `${base}/${t.watcher.id}/resume`)
  expect(resumed.status).toBe(200)
  expect((await t.ana('GET', `${base}/stopped`)).dados).toEqual([])
  const fresh = database.watcher(t.watcher.id)
  expect(fresh?.estado).toBe('active')
  expect(fresh?.pessoaId).not.toBe(t.biaId)
  expect(fresh?.conversaId).not.toBe(t.conversation.id)
  expect(await t.trigger(`http://broto.test/api/hook/hook-watches`)).toBe(404)
  expect(await t.trigger(resumed.dados.url)).toBe(202)
})

test('a member sees only their own stopped watches and cannot act; discarding removes them from the list', async () => {
  const t = await team('discard')
  const caio = browser()
  const invite = await t.ana('POST', `/api/w/${t.ws}/invites`, { email: 'caio@discard.com' })
  await caio('POST', '/api/account/signup', {
    nome: 'Caio',
    email: 'caio@discard.com',
    senha: '12345678',
    convite: invite.dados.link.split('/convite/')[1],
  })
  const base = `/api/w/${t.ws}/watchers`
  await t.ana('DELETE', `/api/w/${t.ws}/members/${t.biaId}`)

  const caioId = database.members(t.ws).find((m) => m.id !== t.anaId)?.id as string
  const mine = database.createConversation(t.ws, 'channel', 'caixa', [
    { tipo: 'person', id: caioId },
    { tipo: 'agent', id: t.shared.id },
  ])
  const seen = database.createWatcher({
    ...t.watcher,
    conversaId: mine.id,
    pessoaId: t.anaId,
    tokenHash: hashOfToken('hook-mine'),
  })
  database.stopWatcher(seen.id)

  expect((await caio('GET', `${base}/stopped`)).dados.map((w: Json) => w.id)).toEqual([seen.id])
  expect((await caio('POST', `${base}/${seen.id}/resume`)).status).toBe(403)
  expect((await caio('DELETE', `${base}/${seen.id}`)).status).toBe(403)
  expect((await caio('POST', `${base}/${t.watcher.id}/resume`)).status).toBe(403)
  expect((await caio('DELETE', `${base}/${t.watcher.id}`)).status).toBe(403)
  expect((await t.ana('DELETE', `${base}/${t.watcher.id}`)).status).toBe(200)
  expect((await t.ana('GET', `${base}/stopped`)).dados.map((w: Json) => w.id)).toEqual([seen.id])
  expect((await t.ana('POST', `${base}/${t.watcher.id}/resume`)).status).toBe(404)
})

test('a one time routine that is already past is not turned back on', async () => {
  const t = await team('once')
  await t.ana('DELETE', `/api/w/${t.ws}/members/${t.biaId}`)
  database.updateRoutine(t.own.id, { quando: 'once', proximaEm: Date.now() - 60_000 })

  expect((await t.ana('PATCH', `${t.base}/${t.own.id}`, { ativa: true })).status).toBe(409)
  expect(database.routine(t.own.id)?.ativa).toBe(false)
})

test('turning back on leaves a conversation the person is not part of', async () => {
  const t = await team('outside')
  const channel = database.createConversation(t.ws, 'channel', 'Fin', [
    { tipo: 'person', id: t.biaId },
    { tipo: 'agent', id: t.shared.id },
  ])
  const routine = (
    await t.bia('POST', t.base, { ...t.fields, agenteId: t.shared.id, conversaId: channel.id })
  ).dados
  const watcher = database.createWatcher({
    workspaceId: t.ws,
    agenteId: t.shared.id,
    conversaId: channel.id,
    threadId: null,
    pessoaId: t.biaId,
    tipo: 'hook',
    alvo: { repeat: true, chamadas: 0 },
    motivo: 'avisar',
    proximaEm: later() * 2,
    expiraEm: later() * 2,
    tokenHash: hashOfToken('hook-channel'),
  })
  await t.ana('DELETE', `/api/w/${t.ws}/members/${t.biaId}`)

  expect((await t.ana('PATCH', `${t.base}/${routine.id}`, { ativa: true })).status).toBe(200)
  const moved = database.routine(routine.id)?.conversaId as string
  expect(database.participates(moved, t.anaId)).toBe(true)
  expect(database.participates(moved, t.biaId)).toBe(false)
  expect((await t.ana('POST', `/api/w/${t.ws}/watchers/${watcher.id}/resume`)).status).toBe(200)
  expect(database.watcher(watcher.id)?.conversaId).not.toBe(channel.id)
})

test('a routine turned back on by who is not responsible writes in their own conversation', async () => {
  const t = await team('other')
  const invite = await t.ana('POST', `/api/w/${t.ws}/invites`, { email: 'caio@other.com' })
  const caio = browser()
  const caioId: string = (
    await caio('POST', '/api/account/signup', {
      nome: 'Caio',
      email: 'caio@other.com',
      senha: '12345678',
      convite: invite.dados.link.split('/convite/')[1],
    })
  ).dados.pessoa.id
  const routine = (await caio('POST', t.base, { ...t.fields, agenteId: t.hers.id, gatilho: 'webhook' })).dados
  await t.ana('DELETE', `/api/w/${t.ws}/members/${caioId}`)

  expect((await t.ana('PATCH', `${t.base}/${routine.id}`, { ativa: true })).status).toBe(200)
  const fresh = await t.ana('POST', `${t.base}/${routine.id}/new-url`)
  expect(await t.trigger(fresh.dados.url)).toBe(202)

  const [event] = received(t.ws, routine.id)
  expect(event?.pessoaId).toBe(t.anaId)
  expect(database.participates(event?.conversaId as string, t.anaId)).toBe(true)
  expect(database.participates(event?.conversaId as string, t.biaId)).toBe(false)
})

test('the direct conversation of who left and came back is not taken over', async () => {
  const t = await team('back')
  await t.ana('DELETE', `/api/w/${t.ws}/members/${t.biaId}`)
  const invite = await t.ana('POST', `/api/w/${t.ws}/invites`, { email: 'bia@back.com' })
  const code = invite.dados.link.split('/convite/')[1]
  expect((await t.bia('POST', `/api/invite/${code}/accept`)).status).toBeLessThan(300)
  expect(database.members(t.ws).map((m) => m.id)).toContain(t.biaId)

  expect((await t.ana('POST', `/api/w/${t.ws}/watchers/${t.watcher.id}/resume`)).status).toBe(200)
  expect(database.watcher(t.watcher.id)?.conversaId).not.toBe(t.conversation.id)
})
