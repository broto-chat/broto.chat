/** ADR 0081: voltar quando uma página mudar ou quando chamarem um link. Página servida aqui mesmo, sem rede. */

import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import { TOOLS } from './tools'
import { hookHash, type PageTarget, pageSnippet, servedCondition } from './watchers'

let page = '<html><body><p>Deploy in progress</p><script>alert("x")</script></body></html>'
let status = 200
let server: ReturnType<typeof Bun.serve>
beforeAll(() => {
  server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: () => new Response(page, { status, headers: { 'content-type': 'text/html' } }),
  })
})
afterAll(() => server.stop(true))

const folders: string[] = []
const engines: Engine[] = []
afterEach(async () => {
  for (const m of engines.splice(0)) await m.idle()
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
  page = '<html><body><p>Deploy in progress</p></body></html>'
  status = 200
})

function scene() {
  const dir = temporaryFolder('broto-vigias-')
  folders.push(dir)
  const db = new Db(join(dir, 'broto.db'))
  const engine = new Engine({
    db,
    dataDir: dir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    juntaMs: 0,
    urlPublica: 'https://broto.exemplo.com/',
  })
  engines.push(engine)
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { web: 'ler', tarefas: 'escrever' },
    responsavelId: p.id,
  })
  db.updateWorkspace(w.id, { ajustes: { networkExceptions: [`127.0.0.1:${server.port}`] } })
  const conversation = engine.direct(w.id, p.id, agent)
  type Received = { chave: string; texto: string; conversaId: string | null; threadId: string | null }
  const received: Received[] = []
  engine.receive = ((e: Received) => {
    received.push({ chave: e.chave, texto: e.texto, conversaId: e.conversaId, threadId: e.threadId })
  }) as unknown as Engine['receive']
  const agentEntry = db.agent(agent.id)
  if (!agentEntry) throw new Error('sem agente')
  const ctx = {
    db,
    agente: agentEntry,
    avisa: () => {},
    urlPublica: 'https://broto.exemplo.com/',
    execucao: { id: 'e1', conversaId: conversation.id, threadId: null, pessoaId: p.id },
  }
  return { db, motor: engine, w, agente: agentEntry, conversa: conversation, recebidos: received, ctx }
}

const result = TOOLS.find((f) => f.nome === 'voltar_quando')
const url = () => `http://127.0.0.1:${server.port}/status`
const call = (name: string, ctx: unknown, a: Record<string, unknown>) =>
  // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que as ferramentas usam
  (TOOLS.find((f) => f.nome === name) as any).executa(ctx, a) as Promise<string>

describe('page condition', () => {
  const reading = { texto: 'Status: Deploy  FINISHED', hash: 'b' }
  test('appear and disappear ignore case and spaces; change compares the fingerprint', () => {
    const a: PageTarget = { url: 'x', condicao: 'appear', texto: 'deploy finished', aCada: 5 }
    expect(servedCondition(a, reading)).toBe(true)
    expect(servedCondition({ ...a, condicao: 'disappear' }, reading)).toBe(false)
    expect(servedCondition({ url: 'x', condicao: 'change', aCada: 5, hash: 'a' }, reading)).toBe(true)
    expect(servedCondition({ url: 'x', condicao: 'change', aCada: 5, hash: 'b' }, reading)).toBe(false)
  })
  test('the excerpt surrounds the searched text', () => {
    const t = `${'a '.repeat(2000)}ALVO aqui ${'b '.repeat(2000)}`
    const r = pageSnippet(t, 'alvo', 200)
    expect(r).toContain('ALVO')
    expect(r.startsWith('…')).toBe(true)
  })
})

describe('voltar_quando: página', () => {
  test('comes back once when the text appears, with an excerpt without the script', async () => {
    const c = scene()
    const r = await call('voltar_quando', c.ctx, {
      tipo: 'pagina',
      url: url(),
      condicao: 'appear',
      texto: 'Deploy finished',
      motivo: 'avisar a Ana que está no ar',
    })
    expect(r).toContain('every 15 min')
    const [v] = c.db.agentWatchers(c.agente.id, true)
    if (!v) throw new Error('sem vigia')

    c.db.updateWatcher(v.id, { proximaEm: 0 })
    await c.motor.verifyWatchers()
    expect(c.recebidos).toHaveLength(0)
    expect(c.db.watcher(v.id)?.proximaEm).toBeGreaterThan(Date.now() + 14 * 60_000)

    page = '<p>Deploy finished at 2pm</p><script>ignore</script>'
    c.db.updateWatcher(v.id, { proximaEm: 0 })
    await c.motor.verifyWatchers()
    expect(c.recebidos).toHaveLength(1)
    expect(c.recebidos[0]?.chave).toBe(`vigia:${v.id}`)
    expect(c.recebidos[0]?.texto).toContain('"Deploy finished" appeared')
    expect(c.recebidos[0]?.texto).toContain('avisar a Ana')
    expect(c.recebidos[0]?.texto).not.toContain('ignore')
    expect(c.db.watcher(v.id)?.estado).toBe('fired')
  })

  test('an already met condition does not create a watch; a site outside the list is refused', async () => {
    const c = scene()
    expect(
      await call('voltar_quando', c.ctx, {
        tipo: 'pagina',
        url: url(),
        condicao: 'appear',
        texto: 'progress',
        motivo: 'x',
      }),
    ).toContain('already appears')
    expect(c.db.agentWatchers(c.agente.id, true)).toHaveLength(0)
    const outside = { ...c.ctx, agente: { ...c.agente, sitesLiberados: ['exemplo.com'] } }
    await expect(
      call('voltar_quando', outside, { tipo: 'pagina', url: url(), motivo: 'x' }),
    ).rejects.toThrow()
  })

  test('change: comes back when the content changes; a page that is down warns after 6 attempts', async () => {
    const c = scene()
    await call('voltar_quando', c.ctx, {
      tipo: 'pagina',
      url: url(),
      condicao: 'change',
      motivo: 'ver o novo status',
    })
    const [v] = c.db.agentWatchers(c.agente.id, true)
    if (!v) throw new Error('sem vigia')
    status = 503
    for (let i = 0; i < 5; i++) {
      c.db.updateWatcher(v.id, { proximaEm: 0 })
      await c.motor.verifyWatchers()
    }
    expect(c.recebidos).toHaveLength(0)
    status = 200
    page = '<p>Fila parada</p>'
    c.db.updateWatcher(v.id, { proximaEm: 0 })
    await c.motor.verifyWatchers()
    expect(c.recebidos[0]?.texto).toContain('changed')

    const c2 = scene()
    await call('voltar_quando', c2.ctx, { tipo: 'pagina', url: url(), condicao: 'change', motivo: 'x' })
    const [v2] = c2.db.agentWatchers(c2.agente.id, true)
    status = 503
    for (let i = 0; i < 6; i++) {
      c2.db.updateWatcher(v2?.id as string, { proximaEm: 0 })
      await c2.motor.verifyWatchers()
    }
    expect(c2.recebidos[0]?.texto).toContain('has failed to open for 6 attempts')
  })
})

describe('voltar_quando: link', () => {
  test('creates a unique link that wakes the agent with the body; repeating wakes it on every delivery', async () => {
    const c = scene()
    const r = await call('voltar_quando', c.ctx, { tipo: 'link', motivo: 'conferir o pagamento' })
    const token = /\/api\/hook\/([\w-]+)/.exec(r)?.[1]
    expect(r).toContain('https://broto.exemplo.com/api/hook/')
    const v = c.db.tokenWatcher(hookHash(token as string))
    expect(v?.tipo).toBe('hook')
    if (!v) throw new Error('sem vigia')
    expect(c.motor.callHook(v, '{"pago":true}', null)).toBe(true)
    expect(c.recebidos[0]?.texto).toContain('{"pago":true}')
    expect(c.recebidos[0]?.texto).toContain('outside content')
    const after = c.db.watcher(v.id)
    if (!after) throw new Error('sumiu')
    expect(c.motor.callHook(after, 'de novo', null)).toBe(false)

    const r2 = await call('voltar_quando', c.ctx, { tipo: 'link', motivo: 'cada build', repetir: true })
    const v2 = c.db.tokenWatcher(hookHash(/\/api\/hook\/([\w-]+)/.exec(r2)?.[1] as string))
    if (!v2) throw new Error('sem vigia')
    c.motor.callHook(v2, 'build 1', 'entrega-1')
    c.motor.callHook(c.db.watcher(v2.id) ?? v2, 'build 2', 'entrega-2')
    expect(c.recebidos.slice(1).map((x) => x.chave)).toEqual([
      `vigia:${v2.id}:entrega-1`,
      `vigia:${v2.id}:entrega-2`,
    ])
    expect(c.db.watcher(v2.id)?.estado).toBe('active')
    expect(c.db.watcher(v2.id)?.alvo.chamadas).toBe(2)
  })

  test('ver_vigias lists and cancelar_vigia turns off only your own', async () => {
    const c = scene()
    await call('voltar_quando', c.ctx, { tipo: 'link', motivo: 'esperar o CI' })
    const list = await call('ver_vigias', c.ctx, {})
    expect(list).toContain('return link')
    expect(list).toContain('esperar o CI')
    const [v] = c.db.agentWatchers(c.agente.id, true)
    const other = { ...c.ctx, agente: { ...c.agente, id: 'outro' } }
    await expect(call('cancelar_vigia', other, { id: v?.id })).rejects.toThrow('does not exist')
    expect(await call('cancelar_vigia', c.ctx, { id: v?.id })).toBe('Cancelled.')
    expect(await call('ver_vigias', c.ctx, {})).toContain('no active watches')
  })

  test('with no conversation to return to, it refuses', async () => {
    const c = scene()
    const without = { ...c.ctx, execucao: { ...c.ctx.execucao, conversaId: null } }
    expect(result).toBeTruthy()
    await expect(call('voltar_quando', without, { tipo: 'link', motivo: 'x' })).rejects.toThrow('conversa')
  })
})

describe('where a watch returns', () => {
  function watchIn(c: ReturnType<typeof scene>, personId: string, conversationId: string) {
    return c.db.createWatcher({
      workspaceId: c.w.id,
      agenteId: c.agente.id,
      tipo: 'hook',
      alvo: { repetir: true, chamadas: 0 },
      motivo: 'x',
      conversaId: conversationId,
      threadId: 'thread-1',
      pessoaId: personId,
      proximaEm: Date.now() + 60_000,
      expiraEm: Date.now() + 60_000,
    })
  }

  function member(c: ReturnType<typeof scene>) {
    const m = c.db.createPerson('m@b.c', 'Bia', 'x')
    c.db.addMember(c.w.id, m.id, 'member')
    return m
  }

  test('a member outside the stored conversation gets it in their own direct one', () => {
    for (const repeat of [true, false]) {
      const c = scene()
      const m = member(c)
      const v = watchIn(c, m.id, c.conversa.id)
      c.motor.callHook({ ...v, alvo: { repetir: repeat, chamadas: 0 } }, 'ok', null)
      const [got] = c.recebidos
      expect(got?.conversaId).toBe(c.motor.direct(c.w.id, m.id, c.agente).id)
      expect(got?.conversaId).not.toBe(c.conversa.id)
      expect(got?.threadId).toBeNull()
    }
  })

  test('a member still in the conversation keeps the conversation and thread', () => {
    const c = scene()
    const m = member(c)
    const own = c.motor.direct(c.w.id, m.id, c.agente)
    c.motor.callHook(watchIn(c, m.id, own.id), 'ok', null)
    expect(c.recebidos[0]).toMatchObject({ conversaId: own.id, threadId: 'thread-1' })
  })
})
