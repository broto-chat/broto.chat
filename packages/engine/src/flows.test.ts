/**
 * Fluxos entre pessoas e agentes: a resposta com @ acorda o colega, a cadeia tem limite, o status
 * repetido não sai e a promessa de voltar vira um retorno marcado. Sem rede.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import type { Agent } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { EVALUATOR_SYSTEM } from './curation'
import { Engine } from './engine'
import type { Provider, RequestRecord, ResponseRecord } from './history'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepare(
  utterances: Record<string, string[]>,
  o: { provedor?: Agent['provedor']; juiz?: (request: RequestRecord) => string } = {},
) {
  const dataDir = temporaryFolder('broto-fluxos-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('ana@b.c', 'Enrick', 'x')
  const w = db.createWorkspace('Time', p.id)
  const time = new Map<string, number>()
  const requests: Record<string, RequestRecord[]> = {}
  const provider = (a: Agent): Provider => ({
    async responde(request: RequestRecord): Promise<ResponseRecord> {
      if (request.leve && o.juiz)
        return { texto: o.juiz(request), chamadas: [], uso: { entrada: 7, saida: 1 } }
      requests[a.nome] = [...(requests[a.nome] ?? []), request]
      const i = time.get(a.nome) ?? 0
      time.set(a.nome, i + 1)
      return {
        texto: utterances[a.nome]?.[i] ?? utterances[a.nome]?.at(-1) ?? 'ok',
        chamadas: [],
        uso: { entrada: 1, saida: 1 },
      }
    },
  })
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: provider,
    paralelas: 8,
    juntaMs: 0,
  })
  const agentEntry = (name: string) =>
    db.createAgent(w.id, {
      nome: name,
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: o.provedor ?? 'demo',
      modelo: 'demo',
      acessos: { conversas: 'escrever' },
      responsavelId: p.id,
    })
  const [max, rui, lia] = [agentEntry('Max'), agentEntry('Rui'), agentEntry('Lia')]
  const channel = db.createConversation(w.id, 'channel', 'tarefas', [{ tipo: 'person', id: p.id }])
  for (const a of [max, rui, lia]) db.addParticipant(channel.id, { tipo: 'agent', id: a.id })
  const speechPerson = (target: Agent, text: string) => {
    const m = db.createMessage({ conversaId: channel.id, autorTipo: 'person', autorId: p.id, texto: text })
    engine.receive({
      workspaceId: w.id,
      agenteId: target.id,
      tipo: 'message',
      chave: `mensagem:${m.id}:${target.id}`,
      conversaId: channel.id,
      pessoaId: p.id,
      texto: text,
      titulo: text,
      prontoEm: Date.now(),
    })
  }
  const ofChannel = () =>
    db
      .messages(channel.id, { limite: 100 })
      .map((m) => `${db.agent(m.autorId ?? '')?.nome ?? 'Enrick'}: ${m.texto}`)
  return {
    db,
    w,
    motor: engine,
    max,
    rui,
    lia,
    canal: channel,
    pessoaFala: speechPerson,
    doCanal: ofChannel,
    pedidos: requests,
  }
}

describe('fluxos entre agentes', () => {
  test('a reply with @ wakes the colleague, and the PM, dev and QA chain moves on its own', async () => {
    const f = prepare({
      Max: ['Refined #1. @Rui can start from the new branch.'],
      Rui: ['Abri o PR 12 da #1. @Lia, revisa por favor.'],
      Lia: ['Revisei o PR 12: aprovado.'],
    })
    f.pessoaFala(f.max, '@Max refina a tarefa 1 e distribui')
    await f.motor.idle(10_000)
    expect(f.doCanal()).toEqual([
      'Enrick: @Max refina a tarefa 1 e distribui',
      'Max: Refined #1. @Rui can start from the new branch.',
      'Rui: Abri o PR 12 da #1. @Lia, revisa por favor.',
      'Lia: Revisei o PR 12: aprovado.',
    ])
  })

  test("the evaluation of a finished task keeps the agent's model", async () => {
    const judged: RequestRecord[] = []
    const f = prepare(
      { Max: ['Done.'] },
      {
        provedor: 'claude-code',
        juiz: (request) => {
          judged.push(request)
          return 'APPROVED: all checked'
        },
      },
    )
    const task = f.db.createTask({ workspaceId: f.w.id, titulo: 'Guide', agenteId: f.max.id })
    f.db.updateTask(task.id, {
      plano: [
        { id: '1', texto: 'write', feito: true, verificacao: 'read' },
        { id: '2', texto: 'review', feito: true, verificacao: 'read' },
      ],
    })
    f.motor.enqueue(
      f.db.createRun({
        workspaceId: f.w.id,
        agenteId: f.max.id,
        conversaId: f.canal.id,
        tarefaId: task.id,
        pedido: 'finish the guide',
      }),
    )
    await f.motor.idle(10_000)
    expect(judged.find((r) => r.sistema === EVALUATOR_SYSTEM)).toMatchObject({
      mantemModelo: true,
      modelo: f.max.modelo,
      ferramentas: [],
    })
  })

  test('a colleague is woken only when the message has something for them', async () => {
    const seen: string[] = []
    const f = prepare(
      {
        Max: [
          'Started #1. When the PR opens I will call @Rui.',
          '@Rui the PR 12 of #1 is open, review it please.',
        ],
        Rui: ['Reviewed PR 12: approved.'],
      },
      {
        provedor: 'claude-code',
        juiz: (request) => {
          const last = request.turnos.at(-1)
          const text = last?.papel === 'usuario' ? last.texto : ''
          seen.push(text)
          return text.includes('review it') ? 'yes' : 'no'
        },
      },
    )
    f.pessoaFala(f.max, '@Max start #1')
    await f.motor.idle(10_000)
    expect(f.doCanal()).toEqual([
      'Enrick: @Max start #1',
      'Max: Started #1. When the PR opens I will call @Rui.',
    ])
    expect(f.db.events(f.w.id, 5, { tipo: 'agente.nao_acordou' })).toHaveLength(1)
    expect(seen[0]).toContain('Teammate: Rui')
    const ofMax = f.db.runs(f.w.id, { limite: 5 }).find((x) => x.agenteId === f.max.id)
    expect(ofMax?.tokensEntrada).toBe(8)
    f.pessoaFala(f.max, '@Max open the PR')
    await f.motor.idle(10_000)
    expect(f.doCanal().at(-1)).toBe('Rui: Reviewed PR 12: approved.')
  })

  test('when the judge fails, the colleague is woken as before', async () => {
    const f = prepare(
      { Max: ['Started #1. When the PR opens I will call @Rui.'], Rui: ['Here.'] },
      {
        provedor: 'claude-code',
        juiz: () => {
          throw new Error('no account')
        },
      },
    )
    f.pessoaFala(f.max, '@Max start #1')
    await f.motor.idle(10_000)
    expect(f.doCanal().at(-1)).toBe('Rui: Here.')
  })

  test('two agents calling each other endlessly stop at the chain limit', async () => {
    const f = prepare({ Max: ['@Rui what now?'], Rui: ['@Max I do not know, and you?'] })
    f.pessoaFala(f.max, '@Max fala com o Rui')
    await f.motor.idle(15_000)
    const ofAgent = f.doCanal().filter((l) => !l.startsWith('Enrick'))
    expect(ofAgent.length).toBeLessThanOrEqual(7)
    expect(f.db.events(f.w.id, 20, { tipo: 'agente.cadeia_longa' })).toHaveLength(1)
  }, 30_000)

  test('woken by a colleague, the agent does not repeat the same status', async () => {
    const status = 'Task #1 is still stalled. Rui has not started and has not answered.'
    const f = prepare({ Max: [status, `${status.replace('continua parada', 'segue parada')}`] })
    for (const n of [1, 2]) {
      f.motor.receive({
        workspaceId: f.w.id,
        agenteId: f.max.id,
        tipo: 'message',
        chave: `marca:x${n}:${f.max.id}:1`,
        conversaId: f.canal.id,
        texto: 'Rui escreveu: preciso do seu ok',
        titulo: 'aviso',
        prontoEm: Date.now(),
      })
      await f.motor.idle(5000)
    }
    expect(f.doCanal()).toEqual([`Max: ${status}`])
    expect(f.db.events(f.w.id, 5, { tipo: 'agente.calou' })).toHaveLength(1)
    expect(JSON.stringify(f.pedidos.Max?.[0]?.turnos)).toContain('not a person')
  })

  test('quem promete voltar ganha o retorno marcado', async () => {
    const f = prepare({ Max: ['Pedi ao Rui. Volto a olhar daqui a duas horas.'] })
    f.pessoaFala(f.max, '@Max como está a #1?')
    await f.motor.idle(5000)
    const r = f.db.routines(f.w.id).find((x) => x.nome.startsWith('Retorno:'))
    expect(r?.conversaId).toBe(f.canal.id)
    expect((r?.proximaEm ?? 0) - Date.now()).toBeGreaterThan(110 * 60_000)
  })
})
