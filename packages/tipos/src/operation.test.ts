import { describe, expect, test } from 'bun:test'
import type { Agent } from './agent'
import { buildOperation, priorityOf } from './operation'
import type { Run } from './run'

const agentEntry = (id: string, name: string) =>
  ({ id, nome: name, cor: 'ouro', estado: 'idle', atividade: '', arquivado: false }) as Agent
const ex = (id: string, agentId: string, state: Run['estado'], extra: Partial<Run> = {}) =>
  ({
    id,
    agenteId: agentId,
    estado: state,
    titulo: id,
    criadoEm: 1000,
    atualizadoEm: 2000,
    conversaId: null,
    tarefaId: null,
    rotinaId: null,
    ...extra,
  }) as Run

describe('operations panel', () => {
  test('priority follows the database queue', () => {
    expect(priorityOf({ conversaId: 'c', tarefaId: null, rotinaId: null })).toBe('conversa')
    expect(priorityOf({ conversaId: 'c', tarefaId: null, rotinaId: null, segundoPlano: true })).toBe('outro')
    expect(priorityOf({ conversaId: 'c', tarefaId: 't', rotinaId: null })).toBe('tarefa')
    expect(priorityOf({ conversaId: null, tarefaId: null, rotinaId: 'r' })).toBe('outro')
  })

  test('counts, sorts the queue and puts whoever is working on top', () => {
    const p = buildOperation({
      capacidade: 16,
      agentes: [agentEntry('a', 'Ana'), agentEntry('b', 'Bia'), agentEntry('c', 'Caio')],
      ativas: [
        ex('r1', 'b', 'running'),
        ex('f-rotina', 'a', 'queued', { rotinaId: 'r', criadoEm: 10 }),
        ex('f-conversa', 'b', 'queued', { conversaId: 'c', criadoEm: 20 }),
        ex('e1', 'c', 'waiting'),
      ],
      terminadas: [
        ex('ok1', 'a', 'ready', { criadoEm: 0, atualizadoEm: 120_000 }),
        ex('ok2', 'a', 'ready', { criadoEm: 0, atualizadoEm: 240_000 }),
        ex('x', 'a', 'failed'),
      ],
      verificacoes: [
        { criadoEm: 5, dados: { repositorio: 'time/app', ok: true } },
        { criadoEm: 9, dados: { repositorio: 'time/app', ok: false, portoesFalhos: ['testes'] } },
        { criadoEm: 7, dados: { repositorio: 'time/app', ok: false, portoesFalhos: ['testes'], regras: 2 } },
      ],
    })
    expect([p.rodando, p.naFila, p.esperando]).toEqual([1, 2, 1])
    expect(p.fila.map((f) => f.id)).toEqual(['f-conversa', 'f-rotina'])
    expect(p.agentes.map((a) => a.nome)).toEqual(['Bia', 'Caio', 'Ana'])
    expect(p.agentes[0]?.naFila).toBe(1)
    expect(p.dia).toEqual({ prontas: 2, falhas: 1, paradas: 0, minutosMedio: 3 })
    expect(p.projetos).toEqual([
      {
        repositorio: 'time/app',
        verificacoes: 3,
        passaram: 1,
        ultimaEm: 9,
        portoesQueFalham: [
          { nome: 'testes', vezes: 2 },
          { nome: 'regras', vezes: 1 },
        ],
        regras: null,
        regrasNoInicio: null,
        evolucaoDasRegras: [],
      },
    ])
  })

  test('the contract rules per project: the current one, the first and the last of each day', () => {
    const DAY = 86_400_000
    const p = buildOperation({
      capacidade: 1,
      agentes: [],
      ativas: [],
      terminadas: [],
      verificacoes: [
        { criadoEm: 20 * DAY + 5, dados: { repositorio: 'time/app', ok: true, regrasNoContrato: 9 } },
        { criadoEm: 2 * DAY + 1, dados: { repositorio: 'time/app', ok: true, regrasNoContrato: 6 } },
        { criadoEm: 20 * DAY + 1, dados: { repositorio: 'time/app', ok: true, regrasNoContrato: 8 } },
        { criadoEm: 2 * DAY + 9, dados: { repositorio: 'time/app', ok: true, regrasNoContrato: 7 } },
        { criadoEm: 21 * DAY, dados: { repositorio: 'time/app', ok: true } },
      ],
    })
    const app = p.projetos[0]
    expect(app?.regras).toBe(9)
    expect(app?.regrasNoInicio).toBe(6)
    expect(app?.evolucaoDasRegras).toEqual([
      { dia: 2 * DAY, regras: 7 },
      { dia: 20 * DAY, regras: 9 },
    ])
    expect(app?.verificacoes).toBe(5)
  })
})
