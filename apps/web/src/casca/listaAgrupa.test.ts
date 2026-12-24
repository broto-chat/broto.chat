import { describe, expect, test } from 'bun:test'
import type { Agent, Conversation, Department, InboxItem } from '@broto/types'
import { agrupaLateral, pedidosPorAgente } from './listaAgrupa'

const agente = (id: string, setorId: string | null) => ({ id, setorId }) as Agent
const canal = (id: string) => ({ id, tipo: 'channel' }) as Conversation
const setor = (id: string, nome: string, ordem: number) => ({ id, nome, ordem, cor: 'bleu' }) as Department

const setores = [setor('prod', 'Product', 2), setor('eng', 'Engineering', 1)]
const itens = [
  { chave: 'rui', agente: agente('rui', 'eng') },
  { chave: 'geral', conversa: canal('geral') },
  { chave: 'max', agente: agente('max', 'prod') },
  { chave: 'seiva', agente: agente('seiva', null) },
  { chave: 'ana', agente: agente('ana', 'prod') },
]
const grupos = (pedidos: string[], ocupados: string[], fixadas: string[] = []) =>
  agrupaLateral(itens, {
    setores,
    pedidos: new Map(pedidos.map((p) => [p, true])),
    ocupados: new Set(ocupados),
    fixadas,
  }).map((g) => [g.chave, g.itens.map((i) => i.chave)])

describe('agrupaLateral', () => {
  test('who needs you comes first, then who is working, then departments and channels', () => {
    expect(grupos(['max'], ['rui', 'max'])).toEqual([
      ['precisa', ['max']],
      ['trabalhando', ['rui']],
      ['prod', ['ana']],
      ['agentes', ['seiva']],
      ['canais', ['geral']],
    ])
  })
  test('pinned keeps the pin order and leaves the other groups', () => {
    expect(grupos(['max'], [], ['geral', 'max'])).toEqual([
      ['fixadas', ['geral', 'max']],
      ['eng', ['rui']],
      ['prod', ['ana']],
      ['agentes', ['seiva']],
    ])
  })
})

describe('pedidosPorAgente', () => {
  test('one request per agent, the most urgent one', () => {
    const item = (tipo: InboxItem['tipo'], agenteId: string, pendente = true) =>
      ({ tipo, agenteId, pendente }) as InboxItem
    const pedidos = pedidosPorAgente(
      [
        item('proposta', 'seiva'),
        item('pergunta', 'seiva'),
        item('mencao', 'bia'),
        item('falha', 'rui', false),
      ],
      [{ agenteId: 'ana' }],
    )
    expect([...pedidos]).toEqual([
      ['ana', 'aprovacao'],
      ['seiva', 'pergunta'],
    ])
  })
})
