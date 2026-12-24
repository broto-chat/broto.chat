/**
 * Agentes conversam: falar num canal (com @ que acorda colegas) ou com uma pessoa, e perguntar à pessoa
 * com opções. Sem rede: o provedor segue um roteiro.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import type { Agent } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'
import { TOOLS } from './tools'
import type { Tool } from './tools/common'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Cada agente segue o seu roteiro: uma chamada de ferramenta por volta e, no fim, um texto. */
function scripts(by: Record<string, Call[]>): (a: Agent) => Provider {
  const step = new Map<string, number>()
  const seen: Record<string, RequestRecord[]> = {}
  const f = (a: Agent): Provider => ({
    async responde(p: RequestRecord): Promise<ResponseRecord> {
      seen[a.nome] = [...(seen[a.nome] ?? []), p]
      const i = step.get(a.nome) ?? 0
      step.set(a.nome, i + 1)
      const c = by[a.nome]?.[i]
      return { texto: c ? '' : `pronto (${a.nome})`, chamadas: c ? [c] : [], uso: { entrada: 1, saida: 1 } }
    },
  })
  return Object.assign(f, { vistos: seen })
}

function prepare(by: Record<string, Call[]>) {
  const dataDir = temporaryFolder('broto-conversam-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('ana@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const r = scripts(by)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: (a) => r(a),
  })
  const fresh = (name: string) =>
    db.createAgent(w.id, {
      nome: name,
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      acessos: { conversas: 'escrever' },
      responsavelId: p.id,
    })
  const teo = fresh('Teo')
  const bia = fresh('Bia')
  const channel = db.createConversation(w.id, 'channel', 'produto', [])
  db.addParticipant(channel.id, { tipo: 'agent', id: teo.id })
  const conversation = engine.direct(w.id, p.id, teo)
  const request = (text: string) => {
    db.createMessage({ conversaId: conversation.id, autorTipo: 'person', autorId: p.id, texto: text })
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: teo.id,
      conversaId: conversation.id,
      pedido: text,
      pessoaId: p.id,
    })
    engine.enqueue(e)
    return e
  }
  return { db, p, w, motor: engine, teo, bia, canal: channel, conversa: conversation, pede: request }
}

const call = (name: string, args: Record<string, unknown>): Call => ({
  id: `c-${name}`,
  nome: name,
  argumentos: args,
})

describe('agentes conversam', () => {
  test('talking in the channel: the message goes out there, @Bia wakes Bia, and the conversation shows where it went', async () => {
    const { db, motor, canal, conversa, bia, pede } = prepare({
      Teo: [call('falar', { para: '#produto', texto: '@Bia o deploy de hoje saiu, confere o painel?' })],
    })
    pede('avise o time no #produto')
    await motor.idle()
    const inChannel = db.messages(canal.id)
    expect(inChannel.some((m) => m.autorTipo === 'agent' && m.texto.includes('deploy'))).toBe(true)
    // a Bia foi acordada no canal e respondeu lá
    expect(inChannel.some((m) => m.autorTipo === 'agent' && m.autorId === bia.id)).toBe(true)
    const final = db.messages(conversa.id).at(-1)
    expect(final?.partes.some((x) => x.tipo === 'speech' && x.onde === '#produto')).toBe(true)
  })

  test('whoever was woken by another agent wakes nobody else (no ping-pong)', async () => {
    const { db, motor, canal, teo, pede } = prepare({
      Teo: [call('falar', { para: '#produto', texto: '@Bia pode olhar?' })],
      Bia: [call('falar', { para: '#produto', texto: '@Teo I looked, and you?' })],
    })
    db.addParticipant(canal.id, { tipo: 'agent', id: teo.id })
    pede('avise a Bia')
    await motor.idle()
    const ofTeo = db.runs(canal.workspaceId, { limite: 50 }).filter((e) => e.agenteId === teo.id)
    // o Teo rodou uma vez só (o pedido da Ana); a menção da Bia não o acordou de novo
    expect(ofTeo).toHaveLength(1)
  })

  test('a channel out of reach and an unknown person become a clear error', async () => {
    const { db, motor, conversa, pede, w } = prepare({
      Teo: [call('falar', { para: '#vendas', texto: 'oi' }), call('falar', { para: 'Zeca', texto: 'oi' })],
    })
    db.createConversation(w.id, 'channel', 'vendas', [])
    pede('fale com todo mundo')
    await motor.idle()
    const steps = db
      .messages(conversa.id)
      .flatMap((m) => m.partes)
      .flatMap((x) => (x.tipo === 'steps' ? x.itens : []))
    expect(steps.filter((x) => x.estado === 'falhou')).toHaveLength(2)
  })

  test("talking with an agent's name teaches chamar_agente, with or without #", async () => {
    const { db, teo, conversa, w } = prepare({})
    const getRun = db.createRun({
      workspaceId: w.id,
      agenteId: teo.id,
      conversaId: conversa.id,
      pedido: 'x',
    })
    const speak = TOOLS.find((f) => f.nome === 'falar')
    const ctx = { db, agente: teo, execucao: getRun, partes: [] } as unknown as Parameters<Tool['executa']>[0]
    for (const target of ['Bia', '#Bia', '@bia'])
      await expect(speak?.executa(ctx, { para: target, texto: 'oi' })).rejects.toThrow(
        'Bia is an agent, not a person or channel. To ask for something and wait for the answer, use chamar_agente',
      )
  })

  test('talking to a person goes to their direct conversation with the agent', async () => {
    const { db, motor, p, teo, w, pede } = prepare({
      Teo: [call('falar', { para: 'Ana', texto: 'Terminei.' })],
    })
    const other = db.createPerson('rui@b.c', 'Rui', 'x')
    db.addMember(w.id, other.id, 'member')
    // a Ana pede numa conversa com o Rui presente? Não: o Teo fala com a Ana, numa conversa direta nova
    const e = pede('me avise')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    const direct = motor.direct(w.id, p.id, teo)
    expect(db.messages(direct.id).length).toBeGreaterThan(0)
  })

  test('asking: waits for the answer and the agent carries on with it', async () => {
    const { db, motor, p, w, pede } = prepare({
      Teo: [call('perguntar', { pergunta: 'Which environment?', opcoes: ['production', 'staging'] })],
    })
    const e = pede('suba a versão')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('waiting')
    const [app] = db.approvals(w.id, 'pending')
    expect(app?.ferramenta).toBe('perguntar')
    db.replyApproval(app?.id ?? '', 'teste')
    motor.decide(app?.id ?? '', 'approved', p.id)
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(db.approval(app?.id ?? '')?.resposta).toBe('teste')
  })
})
