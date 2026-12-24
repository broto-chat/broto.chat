import { describe, expect, test } from 'bun:test'
import { type Agent, buildOperation, type Run } from '@broto/types'
import { operationGroups } from './operationGroups'

const agent = (id: string) =>
  ({ id, nome: id, cor: 'ouro', estado: 'idle', atividade: '', arquivado: false }) as Agent
const ex = (agentId: string, state: Run['estado']) =>
  ({ id: `e-${agentId}`, agenteId: agentId, estado: state, titulo: 'x', criadoEm: 1, atualizadoEm: 2 }) as Run

describe('groups of the Operation screen', () => {
  test('each run state puts the agent in its own group', () => {
    const { agentes } = buildOperation({
      capacidade: 4,
      agentes: ['works', 'waits', 'queued', 'free'].map(agent),
      ativas: [ex('works', 'running'), ex('waits', 'waiting'), ex('queued', 'queued')],
      terminadas: [],
      verificacoes: [],
    })
    const g = operationGroups(agentes)
    expect(g.rodando.map((a) => a.id)).toEqual(['works'])
    expect(g.esperando.map((a) => a.id)).toEqual(['waits'])
    expect(g.livres.map((a) => a.id)).toEqual(['free'])
  })
})
