/** A cut reply is not a finished one, and a broken call does not run. No network: the provider follows a script. */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import { wholeReply } from './engine/cutReply'
import type { Provider, RequestRecord, ResponseRecord } from './history'
import { anthropic } from './providers/anthropic'
import { openai } from './providers/openai'
import { readResponses } from './providers/openaiResponses'

const folders: string[] = []
const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

const usage = { entrada: 1, saida: 1 }

async function run(replies: Omit<ResponseRecord, 'uso'>[]) {
  const dataDir = temporaryFolder('broto-cut-')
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
    provedorDe: (): Provider => ({
      async responde(request: RequestRecord): Promise<ResponseRecord> {
        seen = JSON.stringify(request.turnos)
        const reply = replies[step++] ?? { texto: 'pronto', chamadas: [] }
        return { ...reply, uso: usage }
      },
    }),
  })
  const teo = db.createAgent(ws.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { tarefas: 'escrever' },
    responsavelId: person.id,
  })
  const conversation = engine.direct(ws.id, person.id, teo)
  const created = db.createRun({
    workspaceId: ws.id,
    agenteId: teo.id,
    conversaId: conversation.id,
    pedido: 'vai',
    pessoaId: person.id,
  })
  engine.enqueue(created)
  await engine.idle()
  const messages = db.messages(conversation.id, { limite: 10 })
  return { db, ws, run: db.runs(ws.id).find((r) => r.id === created.id), messages, seen, requests: step }
}

const create = { id: '1', nome: 'criar_tarefa', argumentos: { titulo: 'Revisar' } }

describe('cut reply', () => {
  test('a cut text reply fails the run and keeps what arrived', async () => {
    const { run: done, messages } = await run([{ texto: 'Os passos são', chamadas: [], cut: true }])
    expect(done?.estado).toBe('failed')
    expect(JSON.stringify(messages)).toContain('Os passos são')
    expect(JSON.stringify(messages)).toContain('cortada')
  })

  test('a call in a cut reply does not run and goes back to the model', async () => {
    const { db, ws, seen, run: done } = await run([{ texto: '', chamadas: [create], cut: true }])
    expect(db.tasks(ws.id)).toHaveLength(0)
    expect(seen).toContain('cut at the length limit')
    expect(done?.estado).toBe('ready')
  })

  test('a reply the provider stopped fails the run and runs nothing', async () => {
    const {
      db,
      ws,
      run: done,
      messages,
    } = await run([{ texto: 'Os passos', chamadas: [create], stopped: true }])
    expect(done?.estado).toBe('failed')
    expect(db.tasks(ws.id)).toHaveLength(0)
    expect(JSON.stringify(messages)).toContain('interrompeu')
  })

  test('a one-off answer that is not whole is refused', () => {
    const whole = { texto: 'ok', chamadas: [], uso: usage }
    expect(wholeReply(whole)).toBe(whole)
    expect(() => wholeReply({ ...whole, cut: true })).toThrow()
    expect(() => wholeReply({ ...whole, stopped: true })).toThrow()
  })

  test('a call with invalid arguments does not run', async () => {
    const { db, ws, seen } = await run([{ texto: '', chamadas: [{ ...create, invalid: true }] }])
    expect(db.tasks(ws.id)).toHaveLength(0)
    expect(seen).toContain('not valid JSON')
  })

  test('replies cut one after another end in failure', async () => {
    const cut = { texto: '', chamadas: [create], cut: true as const }
    const { run: done, requests } = await run([cut, cut, cut, cut])
    expect(done?.estado).toBe('failed')
    expect(requests).toBe(3)
  })
})

const request: RequestRecord = {
  sistema: 's',
  turnos: [{ papel: 'usuario', texto: 'vai' }],
  ferramentas: [],
  modelo: 'm',
  pasta: '.',
  esforco: 'low',
}

const reply = (body: object) => {
  globalThis.fetch = (async () => Response.json(body)) as unknown as typeof fetch
}

describe('each provider says when the reply was cut', () => {
  test('Anthropic', async () => {
    reply({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'a' }] })
    expect((await anthropic('k').responde(request)).cut).toBe(true)
    reply({ stop_reason: 'end_turn', content: [] })
    expect((await anthropic('k').responde(request)).cut).toBeUndefined()
  })

  test('Chat Completions, with a half written call', async () => {
    const call = { id: 'c', function: { name: 'criar_tarefa', arguments: '{"titulo":"Rev' } }
    reply({ choices: [{ finish_reason: 'length', message: { tool_calls: [call] } }] })
    const r = await openai('http://localhost:1/v1').responde(request)
    expect(r.cut).toBe(true)
    expect(r.chamadas[0]?.invalid).toBe(true)
  })

  test('Responses', () => {
    const output = [{ type: 'function_call', call_id: 'c', name: 'x', arguments: '{}' }]
    const r = readResponses({ status: 'incomplete', output }, 'm')
    expect(r.cut).toBe(true)
    expect(r.replay).toBeUndefined()
  })

  test('Responses stopped for another reason is not called cut', () => {
    const r = readResponses({ status: 'incomplete', incomplete_details: { reason: 'content_filter' } }, 'm')
    expect(r.cut).toBeUndefined()
    expect(r.stopped).toBe(true)
  })

  test('Chat Completions stopped by the content filter', async () => {
    reply({ choices: [{ finish_reason: 'content_filter', message: { content: 'a' } }] })
    expect((await openai('http://localhost:1/v1').responde(request)).stopped).toBe(true)
  })
})
