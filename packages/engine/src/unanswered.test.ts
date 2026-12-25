/** A reply that ends empty or cut is visible and can be continued. No network: the provider follows a script. */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import type { Provider, ResponseRecord } from './history'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepare(replies: Partial<ResponseRecord>[]) {
  const dataDir = temporaryFolder('broto-unanswered-')
  folders.push(dataDir)
  const db = new Db()
  const person = db.createPerson('ana@b.c', 'Ana', 'x')
  const ws = db.createWorkspace('Time', person.id)
  let step = 0
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: (): Provider => ({
      async responde(): Promise<ResponseRecord> {
        return { texto: '', chamadas: [], uso: { entrada: 1, saida: 1 }, ...replies[step++] }
      },
    }),
  })
  const agent = db.createAgent(ws.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { tarefas: 'escrever' },
    responsavelId: person.id,
  })
  const conversation = engine.direct(ws.id, person.id, agent)
  const run = async () => {
    const e = db.createRun({
      workspaceId: ws.id,
      agenteId: agent.id,
      conversaId: conversation.id,
      pessoaId: person.id,
      pedido: 'do it',
    })
    engine.enqueue(e)
    await engine.idle()
    return db.getRun(e.id) ?? e
  }
  const posted = () => db.messages(conversation.id).filter((m) => m.autorTipo === 'agent')
  const runWith = async (extra: { delegacaoId?: string; rotinaId?: string }) => {
    const e = db.createRun({
      workspaceId: ws.id,
      agenteId: agent.id,
      conversaId: conversation.id,
      pessoaId: person.id,
      pedido: 'do it',
      ...(extra.rotinaId ? { rotinaId: extra.rotinaId } : {}),
    })
    if (extra.delegacaoId) db.updateRun(e.id, { delegacaoId: extra.delegacaoId })
    engine.enqueue(db.getRun(e.id) ?? e)
    await engine.idle()
    return db.getRun(e.id) ?? e
  }
  const runWaiting = async (erro: string) => {
    const e = db.createRun({
      workspaceId: ws.id,
      agenteId: agent.id,
      conversaId: conversation.id,
      pessoaId: person.id,
      pedido: 'do it',
    })
    db.updateRun(e.id, { erro })
    engine.enqueue(db.getRun(e.id) ?? e)
    await engine.idle()
    return db.getRun(e.id) ?? e
  }
  const delegate = () => {
    const origin = db.createRun({ workspaceId: ws.id, agenteId: agent.id, pedido: 'ask' })
    db.updateRun(origin.id, { estado: 'ready' })
    return db.createDelegation({
      workspaceId: ws.id,
      deAgenteId: agent.id,
      paraAgenteId: agent.id,
      origemExecucaoId: origin.id,
      chamadaId: 'c1',
      conversaId: conversation.id,
      pedido: 'do it',
      contexto: '',
      espera: false,
      profundidade: 1,
      cadeia: [agent.id],
      prazoEm: Date.now() + 60_000,
    })
  }
  return {
    runWaiting,
    db,
    engine,
    run,
    runWith,
    delegate,
    posted,
  }
}

describe('unanswered request', () => {
  test('an empty reply to a person shows a notice that can be continued', async () => {
    const x = prepare([])
    const e = await x.run()
    const [m] = x.posted()
    expect(m?.partes.find((p) => p.tipo === 'unanswered')).toMatchObject({ runId: e.id, askerId: e.pessoaId })
    expect(x.db.unansweredMessage(e.conversaId as string, e.id)?.id).toBe(m?.id)
  })

  test('a silence marker without a reaction still shows the notice to the person', async () => {
    const x = prepare([{ texto: '[[silence]]' }])
    await x.run()
    expect(x.posted()[0]?.partes.some((p) => p.tipo === 'unanswered')).toBe(true)
  })

  test('a cut reply keeps the text and offers to continue', async () => {
    const x = prepare([{ texto: 'half of it', cut: true }])
    await x.run()
    const [m] = x.posted()
    expect(m?.texto).toBe('half of it')
    expect(m?.partes.find((p) => p.tipo === 'unanswered')).toMatchObject({ cut: true })
  })

  test('continuing keeps the request as written and tells the model what was already done', async () => {
    const call = { id: 'c1', nome: 'no_such_tool', argumentos: { q: 'report' } }
    const x = prepare([{ chamadas: [call] }, {}, {}, { texto: 'done' }])
    const first = await x.run()
    const again = (from: typeof first, delivered: string) => {
      const next = x.db.createRun({
        workspaceId: from.workspaceId,
        agenteId: from.agenteId,
        conversaId: from.conversaId,
        pessoaId: from.pessoaId,
        pedido: from.pedido,
      })
      x.engine.carryOver(from, next, delivered)
      x.engine.enqueue(next)
      return next
    }
    const second = again(first, '')
    await x.engine.idle()
    const third = again(second, 'half of it')
    await x.engine.idle()
    expect(x.db.getRun(third.id)?.pedido).toBe('do it')
    const [head] = x.db.history<{ texto: string }>(third.id)
    expect(head?.texto).toContain('Request: do it')
    expect(head?.texto).toContain('no_such_tool {"q":"report"}')
    expect(head?.texto).toContain('half of it')
  })

  test('an ordinary reply carries no notice', async () => {
    const x = prepare([{ texto: 'done' }])
    await x.run()
    expect(x.posted()[0]?.partes.some((p) => p.tipo === 'unanswered')).toBe(false)
  })

  test('a delegation that ends empty is not completed', async () => {
    const x = prepare([])
    const d = x.delegate()
    await x.runWith({ delegacaoId: d.id })
    expect(x.db.delegation(d.id)?.estado).toBe('failed')
    expect(x.posted()).toHaveLength(0)
  })

  test('a routine with nothing new stays silent', async () => {
    const x = prepare([{ texto: '[[silence]]' }])
    const e = await x.runWith({ rotinaId: 'r1' })
    expect(e.estado).toBe('ready')
    expect(x.posted()).toHaveLength(0)
  })
})

test('a run that waited drops the waiting reason when it starts', async () => {
  const { runWaiting } = prepare([{ texto: 'done' }])
  const e = await runWaiting('Waiting for the machine to come back')
  expect(e.estado).toBe('ready')
  expect(e.erro ?? null).toBeNull()
})
