import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/tipos/temporary'
import { Engine } from './engine'
import type { Provider, RequestRecord } from './history'

// Com o disco quase cheio, o servidor trava o motor: o que roda volta para a fila sem virar falha,
// nada novo começa, e ao destravar o trabalho segue de onde parou.

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Um provedor que só responde quando liberado, e para quando o sinal aborta. */
function stuckProvider() {
  const requests: RequestRecord[] = []
  let release = false
  const p: Provider = {
    async responde(x) {
      requests.push(x)
      while (!release) {
        if (x.sinal?.aborted) throw new Error('abortado')
        await Bun.sleep(5)
      }
      return { texto: 'terminei', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
  return { p, pedidos: requests, solta: () => (release = true) }
}

function scene(provider: Provider) {
  const dataDir = temporaryFolder('broto-trava-')
  folders.push(dataDir)
  const db = new Db()
  const person = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', person.id)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => provider,
    juntaMs: 0,
  })
  const fresh = (name: string) =>
    db.createAgent(w.id, {
      nome: name,
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'claude-code',
      modelo: 'default',
      acessos: {},
      responsavelId: person.id,
    })
  return { db, w, pessoa: person, motor: engine, novo: fresh }
}

const until = async (f: () => boolean, ms = 3000) => {
  const end = Date.now() + ms
  while (!f()) {
    if (Date.now() > end) throw new Error('did not happen in time')
    await Bun.sleep(5)
  }
}

describe('engine lock (disk almost full)', () => {
  test('what is running goes back to the queue without failing, nothing new starts, and unlocking resumes', async () => {
    const provider = stuckProvider()
    const { db, w, motor, novo, pessoa } = scene(provider.p)
    const lia = novo('Lia')
    const bruno = novo('Bruno')
    const conversation = motor.direct(w.id, pessoa.id, lia)
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: lia.id,
      conversaId: conversation.id,
      pedido: 'testa',
    })
    motor.enqueue(e)
    await until(() => db.getRun(e.id)?.estado === 'running' && provider.pedidos.length === 1)

    const stopped = motor.lock('disco quase cheio')
    expect(stopped.map((x) => x.id)).toEqual([e.id])
    expect(db.getRun(e.id)?.estado).toBe('queued')
    // travar de novo não faz nada
    expect(motor.lock('de novo')).toEqual([])

    // chega trabalho novo: espera, sem começar
    const conversation2 = motor.direct(w.id, pessoa.id, bruno)
    motor.receive({
      workspaceId: w.id,
      agenteId: bruno.id,
      tipo: 'message',
      conversaId: conversation2.id,
      texto: 'oi',
      chave: 'mensagem:x',
    })
    await Bun.sleep(60)
    expect(provider.pedidos).toHaveLength(1)
    expect(db.getRun(e.id)?.estado).toBe('queued')
    expect(db.runs(w.id, {}).filter((x) => x.agenteId === bruno.id)).toHaveLength(0)
    // nada virou falha nem parada
    expect(db.runs(w.id, {}).some((x) => x.estado === 'failed' || x.estado === 'stopped')).toBe(false)

    provider.solta()
    expect(motor.unlock()).toBe(true)
    expect(motor.unlock()).toBe(false)
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(db.runs(w.id, {}).find((x) => x.agenteId === bruno.id)?.estado).toBe('ready')
  })
})
