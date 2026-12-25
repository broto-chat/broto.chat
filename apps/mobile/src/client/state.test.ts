import { describe, expect, test } from 'bun:test'
import type { Conversation, Message } from '@broto/types'
import { applyNotice, inOrder, type State } from './state'

const conversation = (id: string, lastAt: number): Conversation => ({
  id,
  workspaceId: 'w',
  tipo: 'direct',
  nome: id,
  descricao: '',
  agenteId: null,
  criadoEm: 0,
  ultimaEm: lastAt,
  naoLidas: 0,
})
const message = (
  id: string,
  authorType: Message['autorTipo'],
  authorId: string,
  threadId: string | null = null,
): Message => ({
  id,
  conversaId: 'c1',
  threadId,
  autorTipo: authorType,
  autorId: authorId,
  texto: `texto ${id}`,
  partes: [],
  execucaoId: null,
  criadoEm: 100,
})
const base: State = {
  carregando: false,
  cliente: null,
  workspaceId: 'w',
  pessoa: null,
  nomeDoTime: '',
  agentes: [],
  conversas: [conversation('c1', 10), conversation('c2', 20)],
  aprovacoes: [],
  tarefas: [],
  mensagens: { c1: [] },
  aoVivo: true,
}

describe('notices in the app state', () => {
  test('an agent message enters the conversation, raises the preview and counts as unread', () => {
    const e = applyNotice(
      base,
      { tipo: 'mensagem', conversaId: 'c1', mensagem: message('m1', 'agent', 'a1') },
      'eu',
      null,
    )
    expect(e.mensagens.c1?.map((m) => m.id)).toEqual(['m1'])
    expect(e.conversas.find((c) => c.id === 'c1')).toMatchObject({ naoLidas: 1, ultimaEm: 100 })
    expect(inOrder(e.conversas).map((c) => c.id)).toEqual(['c1', 'c2'])
    // o mesmo aviso de novo não duplica
    const again = applyNotice(
      e,
      { tipo: 'mensagem', conversaId: 'c1', mensagem: message('m1', 'agent', 'a1') },
      'eu',
      null,
    )
    expect(again.mensagens.c1).toHaveLength(1)
  })

  test("my own message and the open conversation's do not count as unread; thread is left out", () => {
    const my = applyNotice(
      base,
      { tipo: 'mensagem', conversaId: 'c1', mensagem: message('m1', 'person', 'eu') },
      'eu',
      null,
    )
    expect(my.conversas.find((c) => c.id === 'c1')?.naoLidas).toBe(0)
    const openItem = applyNotice(
      base,
      { tipo: 'mensagem', conversaId: 'c1', mensagem: message('m2', 'agent', 'a1') },
      'eu',
      'c1',
    )
    expect(openItem.conversas.find((c) => c.id === 'c1')?.naoLidas).toBe(0)
    const thread = applyNotice(
      base,
      { tipo: 'mensagem', conversaId: 'c1', mensagem: message('m3', 'agent', 'a1', 'm1') },
      'eu',
      null,
    )
    expect(thread.mensagens.c1).toHaveLength(0)
  })

  test('an archived or removed conversation leaves the list; a new one enters', () => {
    const outside = applyNotice(
      base,
      { tipo: 'conversa', conversa: { ...conversation('c1', 10), arquivada: true } },
      'eu',
      null,
    )
    expect(outside.conversas.map((c) => c.id)).toEqual(['c2'])
    const fresh = applyNotice(base, { tipo: 'conversa', conversa: conversation('c3', 30) }, 'eu', null)
    expect(fresh.conversas).toHaveLength(3)
  })
})
