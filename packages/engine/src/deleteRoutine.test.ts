import { describe, expect, test } from 'bun:test'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'

const build = () => {
  const db = new Db()
  const person = db.createPerson('a@b.c', 'Ana', 'x')
  const ws = db.createWorkspace('Time', person.id)
  const agent = db.createAgent(ws.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: person.id,
  })
  const engine = new Engine({
    db,
    dataDir: temporaryFolder('broto-delete-routine-'),
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
  })
  const routine = db.createRoutine({
    workspaceId: ws.id,
    agenteId: agent.id,
    nome: 'Report',
    gatilho: 'schedule',
    quando: '0 9 * * *',
    instrucao: 'Send the report.',
    conversaId: null,
    proximaEm: null,
  })
  const run = () =>
    db.createRun({ workspaceId: ws.id, agenteId: agent.id, pedido: 'other', pessoaId: person.id })
  return { db, engine, agent, routine, ws, person, run }
}

describe('deleting a routine', () => {
  test('drops what it left waiting for a busy agent', () => {
    const { db, engine, routine, run } = build()
    const busy = run()
    db.updateRun(busy.id, { estado: 'running' })
    engine.fireRoutine(routine)
    expect(engine.consumeEvents()).toBe(0)

    db.deleteRoutine(routine.id)
    db.updateRun(busy.id, { estado: 'ready' })
    expect(engine.consumeEvents()).toBe(0)
  })

  test('stops its run that has not started yet', () => {
    const { db, engine, routine, ws } = build()
    engine.fireRoutine(routine)
    expect(engine.consumeEvents()).toBe(1)
    const [queued] = db.runs(ws.id, { rotinaId: routine.id })

    const stopped = db.deleteRoutine(routine.id)
    expect(stopped.map((r) => r.id)).toEqual([queued?.id as string])
    expect(db.getRun(queued?.id as string)?.estado).toBe('stopped')
    expect(db.queueNext()).toBeNull()
  })

  test('keeps a run that already started', () => {
    const { db, engine, routine, ws } = build()
    engine.fireRoutine(routine)
    engine.consumeEvents()
    const [started] = db.runs(ws.id, { rotinaId: routine.id })
    db.updateRun(started?.id as string, { estado: 'running' })

    expect(db.deleteRoutine(routine.id)).toEqual([])
    expect(db.getRun(started?.id as string)?.estado).toBe('running')
  })
})
