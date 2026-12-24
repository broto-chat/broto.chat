import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/tipos/temporary'
import { Engine } from './engine'
import type { Provider, RequestRecord } from './history'

const folders: string[] = []
const engines: Engine[] = []
afterEach(async () => {
  await Promise.all(engines.splice(0).map((m) => m.idle().catch(() => {})))
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Provedor que só termina quando mandam parar. */
const lock: Provider = {
  responde: (p: RequestRecord) =>
    new Promise((_, reject) => {
      p.sinal?.addEventListener('abort', () => reject(new Error('parado')))
    }),
}

function scene() {
  const dataDir = temporaryFolder('broto-parada-')
  folders.push(dataDir)
  const db = new Db()
  const owner = db.createPerson('rita@a.com', 'Rita', 'x')
  const w = db.createWorkspace('Time', owner.id)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => lock,
    juntaMs: 0,
  })
  engines.push(engine)
  const agent = db.createAgent(w.id, {
    nome: 'Seiva',
    funcao: '',
    cor: 'ouro',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: owner.id,
  })
  const conversation = engine.direct(w.id, owner.id, agent)
  const request = () => {
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agent.id,
      conversaId: conversation.id,
      pessoaId: owner.id,
      pedido: 'faça algo longo',
    })
    engine.enqueue(e)
    return e
  }
  return { db, motor: engine, w, dona: owner, pede: request }
}

describe('parar tudo', () => {
  test('with no work the team is idle', () => {
    const { motor, w } = scene()
    expect(motor.teamSituation(w.id)).toEqual({ estado: 'ocioso', abertas: 0, agentes: [] })
  })

  test('without confirming, it only shows what would be stopped and stops nothing', async () => {
    const { motor, db, w, dona, pede } = scene()
    const e = pede()
    await Bun.sleep(30)
    const r = motor.toEverything(w.id, dona.id, false)
    expect(r.confirmou).toBe(false)
    expect(r.situacao.estado).toBe('trabalhando')
    expect(r.situacao.abertas).toBe(1)
    expect(db.getRun(e.id)?.estado).not.toBe('stopped')
    motor.toEverything(w.id, dona.id, true)
  })

  test('confirmed stops everything, leaves a trace and goes back to idle', async () => {
    const { motor, db, w, dona, pede } = scene()
    const a = pede()
    await Bun.sleep(30)
    const r = motor.toEverything(w.id, dona.id, true)
    expect(r.confirmou).toBe(true)
    if (r.confirmou) expect(r.paradas).toEqual([a.id])
    expect(db.getRun(a.id)?.estado).toBe('stopped')
    await motor.idle()
    expect(motor.teamSituation(w.id).estado).toBe('ocioso')
    const trace = db.events(w.id, 100, { tipo: 'time.parou' })
    expect(JSON.stringify(trace)).toContain('time.parou')
  })

  test('stopping again neither repeats the trace nor fails', async () => {
    const { motor, w, dona, pede, db } = scene()
    pede()
    await Bun.sleep(30)
    motor.toEverything(w.id, dona.id, true)
    await motor.idle()
    const r = motor.toEverything(w.id, dona.id, true)
    expect(r.confirmou && r.paradas).toEqual([])
    const n = (JSON.stringify(db.events(w.id, 100, { tipo: 'time.parou' })).match(/time\.parou/g) ?? [])
      .length
    expect(n).toBe(1)
  })
})
