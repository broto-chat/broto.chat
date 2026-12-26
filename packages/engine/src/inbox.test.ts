import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function engineIn(db: Db, workerId: string, mergeMs = 0) {
  const dataDir = temporaryFolder('broto-caixa-')
  folders.push(dataDir)
  return new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    workerId,
    leaseMs: 1000,
    juntaMs: mergeMs,
  })
}

function scene(mergeMs = 0) {
  const db = new Db()
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: p.id,
  })
  const engine = engineIn(db, 'a', mergeMs)
  const conversation = engine.direct(w.id, p.id, agent)
  const message = (text: string, key?: string) =>
    engine.receive({
      workspaceId: w.id,
      agenteId: agent.id,
      tipo: 'message',
      chave: key ?? null,
      conversaId: conversation.id,
      pessoaId: p.id,
      texto: text,
    })
  return { db, p, w, agente: agent, motor: engine, conversa: conversation, mensagem: message }
}

describe('caixa de entrada', () => {
  test('the same event with the same key enters only once', async () => {
    const { db, w, motor, mensagem } = scene()
    const a = mensagem('oi', 'entrega-1')
    const b = mensagem('oi', 'entrega-1')
    expect(a.novo).toBe(true)
    expect(b.novo).toBe(false)
    expect(b.evento.id).toBe(a.evento.id)
    await motor.idle()
    expect(db.runs(w.id)).toHaveLength(1)
    expect(db.inputEvents(w.id).map((e) => e.estado)).toEqual(['done'])
  })

  test('consecutive messages become a single run', async () => {
    const { db, w, motor, mensagem } = scene(60)
    mensagem('primeiro')
    mensagem('segundo')
    mensagem('terceiro')
    await Bun.sleep(80)
    await motor.idle()
    const es = db.runs(w.id)
    expect(es).toHaveLength(1)
    expect(es[0]?.pedido).toContain('3 messages arrived')
    expect(es[0]?.pedido.indexOf('primeiro')).toBeLessThan(es[0]?.pedido.indexOf('terceiro') ?? 0)
    expect(db.inputEvents(w.id).every((e) => e.estado === 'done' && e.execucaoId === es[0]?.id)).toBe(true)
  })

  test('each person in a conversation gets their own run', async () => {
    const { db, w, p, agente, motor, conversa } = scene()
    const bia = db.createPerson('bia@b.c', 'Bia', 'x')
    db.addMember(w.id, bia.id, 'member')
    for (const [personId, text] of [
      [bia.id, 'pedido da Bia'],
      [p.id, 'pedido da Ana'],
      [bia.id, 'mais um da Bia'],
    ] as const)
      db.createEvent({
        workspaceId: w.id,
        agenteId: agente.id,
        tipo: 'message',
        conversaId: conversa.id,
        pessoaId: personId,
        texto: text,
      })
    motor.enqueue()
    await motor.idle()
    const runs = db.runs(w.id)
    const of = (id: string) => runs.filter((r) => r.pessoaId === id).map((r) => r.pedido)
    expect(runs).toHaveLength(2)
    expect(of(p.id)).toEqual(['pedido da Ana'])
    expect(of(bia.id)[0]).toContain('pedido da Bia')
    expect(of(bia.id)[0]).toContain('mais um da Bia')
    expect(of(bia.id)[0]).not.toContain('pedido da Ana')
  })

  test('closing cancels what was waiting to merge messages', async () => {
    const { db, w, motor, mensagem } = scene(30)
    mensagem('oi')
    motor.encerra()
    await Bun.sleep(60)
    expect(db.runs(w.id)).toHaveLength(0)
  })

  test('a database closed too early does not bring down the message merge timer', async () => {
    const { db, mensagem } = scene(30)
    mensagem('oi')
    db.close()
    const errors: unknown[] = []
    const original = console.error
    console.error = (...a: unknown[]) => errors.push(a)
    try {
      await Bun.sleep(60)
    } finally {
      console.error = original
    }
    expect(errors).toHaveLength(1)
  })

  test('with the agent busy, what arrives waits for the next run', () => {
    const { db, w, agente, conversa, motor } = scene()
    db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'antes' })
    db.createEvent({
      workspaceId: w.id,
      agenteId: agente.id,
      tipo: 'message',
      conversaId: conversa.id,
      texto: 'depois',
    })
    expect(motor.consumeEvents()).toBe(0)
    expect(db.inputEvents(w.id)[0]?.estado).toBe('pending')
  })

  test('a run from a server that died goes back to the queue when the lease expires', () => {
    const { db, w, agente, conversa } = scene()
    const other = engineIn(db, 'b')
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'oi',
    })
    const get = db.getFromQueue('a', 1000)
    expect(get?.id).toBe(e.id)
    // o outro servidor não pega o mesmo trabalho enquanto o lease vale
    expect(db.getFromQueue('b', 1000)).toBeNull()
    expect(db.recoverRuns(Date.now())).toBe(0)
    // passou do prazo sem renovar: o batimento de quem está vivo devolve à fila
    other.hit(Date.now() + 5000)
    expect(db.getRun(e.id)?.estado).toBe('queued')
  })

  test('with two servers, the routine fires only once', async () => {
    const { db, w, agente, motor } = scene()
    const other = engineIn(db, 'b')
    const r = db.createRoutine({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Resumo',
      quando: '0 8 * * *',
      instrucao: 'oi',
      proximaEm: 1,
    })
    const expired = db.routine(r.id)
    if (!expired) throw new Error('rotina sumiu')
    const t = Date.now()
    motor.verifyRoutines(t)
    // o segundo servidor leu a rotina antes do avanço: a troca condicional barra
    expect(db.advanceRoutine(r.id, expired.proximaEm, { proximaEm: t + 1, ultimaEm: t })).toBe(false)
    other.verifyRoutines(t)
    await motor.idle()
    await other.idle()
    expect(db.runs(w.id)).toHaveLength(1)
    expect(db.routine(r.id)?.ultimoEstado).toBe('ready')
  })

  test('a repeated webhook with the same delivery id runs once', async () => {
    const { db, w, agente, motor } = scene()
    const r = db.createRoutine({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Pedidos',
      quando: 'webhook',
      gatilho: 'webhook',
      instrucao: 'processe',
    })
    expect(motor.fireRoutine(r, '{"n":1}', 'd-1')?.novo).toBe(true)
    expect(motor.fireRoutine(r, '{"n":1}', 'd-1')?.novo).toBe(false)
    await motor.idle()
    expect(db.runs(w.id)).toHaveLength(1)
  })
})
