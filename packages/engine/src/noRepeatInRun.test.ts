/** The same task or message asked twice in one run is written once. No network: the provider follows a script. */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

async function run(calls: Call[]) {
  const dataDir = temporaryFolder('broto-once-')
  folders.push(dataDir)
  const db = new Db()
  const person = db.createPerson('ana@b.c', 'Ana', 'x')
  const ws = db.createWorkspace('Time', person.id)
  let step = 0
  let seen = ''
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: (agent): Provider => ({
      async responde(request: RequestRecord): Promise<ResponseRecord> {
        const call = agent.nome === 'Teo' ? calls[step++] : undefined
        if (agent.nome === 'Teo' && !call) seen += JSON.stringify(request)
        return { texto: call ? '' : 'pronto', chamadas: call ? [call] : [], uso: { entrada: 1, saida: 1 } }
      },
    }),
  })
  const fresh = (name: string) =>
    db.createAgent(ws.id, {
      nome: name,
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      acessos: { conversas: 'escrever', tarefas: 'escrever', gestao: 'escrever' },
      responsavelId: person.id,
    })
  const teo = fresh('Teo')
  const bia = fresh('Bia')
  const channel = db.createConversation(ws.id, 'channel', 'produto', [])
  db.addParticipant(channel.id, { tipo: 'agent', id: teo.id })
  const conversation = engine.direct(ws.id, person.id, teo)
  engine.enqueue(
    db.createRun({
      workspaceId: ws.id,
      agenteId: teo.id,
      conversaId: conversation.id,
      pedido: 'vai',
      pessoaId: person.id,
    }),
  )
  await engine.idle()
  return { db, ws, bia, channel, seen }
}

const call = (id: string, name: string, args: Record<string, unknown>): Call => ({
  id,
  nome: name,
  argumentos: args,
})

describe('the same write twice in one run', () => {
  test('creates one task and answers the second call with its number', async () => {
    const { db, ws, seen } = await run([
      call('1', 'criar_tarefa', { titulo: 'Revisar o PR', agente: 'Bia' }),
      call('2', 'criar_tarefa', { titulo: 'revisar  o PR ', agente: 'Bia' }),
    ])
    const tasks = db.tasks(ws.id)
    expect(tasks).toHaveLength(1)
    expect(seen).toContain(`Task #${tasks[0]?.numero} was already created`)
  })

  test('another owner or title is another task', async () => {
    const { db, ws } = await run([
      call('1', 'criar_tarefa', { titulo: 'Revisar o PR', agente: 'Bia' }),
      call('2', 'criar_tarefa', { titulo: 'Revisar o PR' }),
      call('3', 'criar_tarefa', { titulo: 'Testar o PR', agente: 'Bia' }),
    ])
    expect(db.tasks(ws.id)).toHaveLength(3)
  })

  test('a different request under the same title is sent, an identical one is not', async () => {
    const order = { agentes: ['Bia'], titulo: 'Revisar', pedido: 'Revise o PR 1' }
    const { db, ws, bia, seen } = await run([
      call('1', 'mandar_fazer', order),
      call('2', 'mandar_fazer', { ...order, pedido: 'Revise o PR 2' }),
      call('3', 'mandar_fazer', order),
    ])
    expect(db.tasks(ws.id)).toHaveLength(2)
    expect(db.runs(ws.id).filter((r) => r.agenteId === bia.id)).toHaveLength(2)
    expect(seen).toContain('already sent in this run')
  })

  test('a task with other details under the same title is another task', async () => {
    const task = { titulo: 'Revisar', agente: 'Bia', descricao: 'PR 1' }
    const { db, ws } = await run([
      call('1', 'criar_tarefa', task),
      call('2', 'criar_tarefa', { ...task, descricao: 'PR 2' }),
      call('3', 'criar_tarefa', task),
    ])
    expect(db.tasks(ws.id)).toHaveLength(2)
  })

  test('a message that differs only in letter case is another message', async () => {
    const { db, channel } = await run([
      call('1', 'falar', { para: '#produto', texto: 'use a chave ab' }),
      call('2', 'falar', { para: '#produto', texto: 'use a chave AB' }),
    ])
    expect(db.messages(channel.id, { limite: 10 })).toHaveLength(2)
  })

  test('sends one message and wakes the tagged agent once', async () => {
    const message = { para: '#produto', texto: '@Bia pode revisar?' }
    const { db, ws, bia, channel, seen } = await run([
      call('1', 'falar', message),
      call('2', 'falar', message),
    ])
    expect(db.messages(channel.id, { limite: 10 }).filter((m) => m.texto === message.texto)).toHaveLength(1)
    expect(db.runs(ws.id).filter((r) => r.agenteId === bia.id)).toHaveLength(1)
    expect(seen).toContain('already sent')
  })
})
