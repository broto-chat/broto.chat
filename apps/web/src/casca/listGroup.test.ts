import { describe, expect, test } from 'bun:test'
import type { Agent, Conversation, Department, InboxItem } from '@broto/types'
import { groupLateral, pedidosPorAgente } from './listGroup'

const agent = (id: string, departmentId: string | null) => ({ id, setorId: departmentId }) as Agent
const channel = (id: string) => ({ id, tipo: 'channel' }) as Conversation
const department = (id: string, name: string, order: number) =>
  ({ id, nome: name, ordem: order, cor: 'bleu' }) as Department

const departments = [department('prod', 'Product', 2), department('eng', 'Engineering', 1)]
const items = [
  { chave: 'rui', agente: agent('rui', 'eng') },
  { chave: 'geral', conversa: channel('geral') },
  { chave: 'max', agente: agent('max', 'prod') },
  { chave: 'seiva', agente: agent('seiva', null) },
  { chave: 'ana', agente: agent('ana', 'prod') },
]
const groups = (requests: string[], busy: string[], pinned: string[] = []) =>
  groupLateral(items, {
    setores: departments,
    pedidos: new Map(requests.map((p) => [p, true])),
    ocupados: new Set(busy),
    fixadas: pinned,
  }).map((g) => [g.chave, g.itens.map((i) => i.chave)])

describe('agrupaLateral', () => {
  test('who needs you comes first, then who is working, then departments and channels', () => {
    expect(groups(['max'], ['rui', 'max'])).toEqual([
      ['precisa', ['max']],
      ['trabalhando', ['rui']],
      ['prod', ['ana']],
      ['agentes', ['seiva']],
      ['canais', ['geral']],
    ])
  })
  test('pinned keeps the pin order and leaves the other groups', () => {
    expect(groups(['max'], [], ['geral', 'max'])).toEqual([
      ['fixadas', ['geral', 'max']],
      ['eng', ['rui']],
      ['prod', ['ana']],
      ['agentes', ['seiva']],
    ])
  })
})

describe('pedidosPorAgente', () => {
  test('one request per agent, the most urgent one', () => {
    const item = (type: InboxItem['tipo'], agentId: string, pending = true) =>
      ({ tipo: type, agenteId: agentId, pendente: pending }) as InboxItem
    const requests = pedidosPorAgente(
      [
        item('proposta', 'seiva'),
        item('pergunta', 'seiva'),
        item('mencao', 'bia'),
        item('falha', 'rui', false),
      ],
      [{ agenteId: 'ana' }],
    )
    expect([...requests]).toEqual([
      ['ana', 'aprovacao'],
      ['seiva', 'pergunta'],
    ])
  })
})
