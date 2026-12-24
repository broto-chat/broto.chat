import { describe, expect, test } from 'bun:test'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/tipos/temporary'
import { Brakes, MAX_ALERTS } from './brakes'
import { Engine } from './engine'

const p = { tetoTrabalhos: 2, janelaTetoMs: 1000, janelaAlertaMs: 500 }

describe('freios', () => {
  test('the alert map does not grow without limit with 5000 distinct titles', () => {
    const f = new Brakes(p)
    for (let i = 0; i < 5000; i++) f.summarizeAlert('a', `titulo-${i}`, i)
    expect(f.alertasGuardados).toBeLessThanOrEqual(MAX_ALERTS)
    expect(f.summarizeAlert('a', 'titulo-4999', 5000)).toBe(1)
  })

  test('expired windows are pruned', () => {
    const f = new Brakes(p)
    for (let i = 0; i < MAX_ALERTS; i++) f.summarizeAlert('a', `t-${i}`, 0)
    f.summarizeAlert('a', 'novo', 10_000)
    expect(f.alertasGuardados).toBe(1)
  })

  test('teto de trabalhos por agente e por janela', () => {
    const f = new Brakes(p)
    expect(f.canStart('a', 0)).toBe(true)
    expect(f.canStart('a', 10)).toBe(true)
    expect(f.canStart('a', 20)).toBe(false)
    expect(f.canStart('b', 20)).toBe(true)
    expect(f.canStart('a', 1500)).toBe(true)
  })

  test('teto 0 desliga', () => {
    const f = new Brakes({ ...p, tetoTrabalhos: 0 })
    for (let i = 0; i < 50; i++) expect(f.canStart('a', i)).toBe(true)
  })

  test('a repeated alert in the window becomes a summary; after the window another opens', () => {
    const f = new Brakes(p)
    expect(f.summarizeAlert('a', 'x', 0)).toBe(0)
    expect(f.summarizeAlert('a', 'x', 100)).toBe(1)
    expect(f.summarizeAlert('a', 'x', 200)).toBe(2)
    expect(f.summarizeAlert('a', 'y', 200)).toBe(0)
    expect(f.summarizeAlert('a', 'x', 600)).toBe(0)
  })
})

describe('engine brakes', () => {
  const build = (brakes: object) => {
    const db = new Db()
    const pes = db.createPerson('a@b.c', 'Ana', 'x')
    const w = db.createWorkspace('Time', pes.id)
    const agent = db.createAgent(w.id, {
      nome: 'Teo',
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: pes.id,
    })
    const dataDir = temporaryFolder('broto-freios-')
    const engine = new Engine({
      db,
      dataDir,
      avisa: () => {},
      chave: () => undefined,
      ollamaUrl: 'http://localhost:11434',
      claudeBin: 'claude',
      freios: brakes,
    })
    const event = (type: 'webhook' | 'routine', title: string) =>
      db.createEvent({
        workspaceId: w.id,
        agenteId: agent.id,
        tipo: type,
        titulo: title,
        texto: title,
        prontoEm: 0,
      })
    return { db, w, agente: agent, pes, motor: engine, evento: event }
  }
  const close = (db: Db, w: { id: string }) => {
    for (const e of db.runs(w.id)) db.updateRun(e.id, { estado: 'ready' })
  }

  test('a repeated alert becomes a summary and creates no run', () => {
    const { db, w, motor, evento } = build({ tetoTrabalhos: 0 })
    evento('webhook', 'disco cheio')
    expect(motor.consumeEvents()).toBe(1)
    close(db, w)
    evento('webhook', 'disco cheio')
    expect(motor.consumeEvents()).toBe(0)
    expect(db.runs(w.id)).toHaveLength(1)
    expect(db.inputEvents(w.id).map((e) => e.estado)).toContain('discarded')
    expect(db.events(w.id).some((e) => e.tipo === 'freio.alerta')).toBe(true)
  })

  test('job cap refuses with a trace', () => {
    const { db, w, motor, evento } = build({ tetoTrabalhos: 1, janelaAlertaMs: 0 })
    evento('routine', 'a')
    expect(motor.consumeEvents()).toBe(1)
    close(db, w)
    evento('routine', 'b')
    expect(motor.consumeEvents()).toBe(0)
    expect(db.runs(w.id)).toHaveLength(1)
    expect(db.events(w.id).some((e) => e.tipo === 'freio.teto')).toBe(true)
  })

  test("a person's message is not dropped by the cap: it stays in the inbox and the conversation gets a single notice", () => {
    const { db, w, agente, pes, motor } = build({ tetoTrabalhos: 1, janelaAlertaMs: 0 })
    const conversation = db.createConversation(
      w.id,
      'direct',
      'Ana e Teo',
      [
        { tipo: 'person', id: pes.id },
        { tipo: 'agent', id: agente.id },
      ],
      { agenteId: agente.id },
    )
    const msg = (text: string) =>
      db.createEvent({
        workspaceId: w.id,
        agenteId: agente.id,
        tipo: 'message',
        conversaId: conversation.id,
        texto: text,
        prontoEm: 0,
      })
    msg('um')
    expect(motor.consumeEvents()).toBe(1)
    close(db, w)
    msg('dois')
    expect(motor.consumeEvents()).toBe(0)
    expect(motor.consumeEvents()).toBe(0)
    expect(db.inputEvents(w.id).filter((e) => e.estado === 'pending')).toHaveLength(1)
    const notices = db.messages(conversation.id).filter((m) => m.texto.includes('vou esperar'))
    expect(notices).toHaveLength(1)
  })

  test('run now (routine type) and alerts from different routines do not become a summary', () => {
    const { db, w, motor, evento } = build({ tetoTrabalhos: 0 })
    evento('routine', 'manual')
    expect(motor.consumeEvents()).toBe(1)
    close(db, w)
    evento('routine', 'manual')
    expect(motor.consumeEvents()).toBe(1)
    expect(db.events(w.id).some((e) => e.tipo === 'freio.alerta')).toBe(false)
  })
})
