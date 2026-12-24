import { describe, expect, test } from 'bun:test'
import type { Conversation, Message } from '@broto/tipos'
import { aplicaAviso, type Estado, emOrdem } from './estado'

const conversa = (id: string, ultimaEm: number): Conversation => ({
  id,
  workspaceId: 'w',
  tipo: 'direct',
  nome: id,
  descricao: '',
  agenteId: null,
  criadoEm: 0,
  ultimaEm,
  naoLidas: 0,
})
const mensagem = (
  id: string,
  autorTipo: Message['autorTipo'],
  autorId: string,
  threadId: string | null = null,
): Message => ({
  id,
  conversaId: 'c1',
  threadId,
  autorTipo,
  autorId,
  texto: `texto ${id}`,
  partes: [],
  execucaoId: null,
  criadoEm: 100,
})
const base: Estado = {
  carregando: false,
  cliente: null,
  workspaceId: 'w',
  pessoa: null,
  nomeDoTime: '',
  agentes: [],
  conversas: [conversa('c1', 10), conversa('c2', 20)],
  aprovacoes: [],
  tarefas: [],
  mensagens: { c1: [] },
  aoVivo: true,
}

describe('notices in the app state', () => {
  test('an agent message enters the conversation, raises the preview and counts as unread', () => {
    const e = aplicaAviso(
      base,
      { tipo: 'mensagem', conversaId: 'c1', mensagem: mensagem('m1', 'agent', 'a1') },
      'eu',
      null,
    )
    expect(e.mensagens.c1?.map((m) => m.id)).toEqual(['m1'])
    expect(e.conversas.find((c) => c.id === 'c1')).toMatchObject({ naoLidas: 1, ultimaEm: 100 })
    expect(emOrdem(e.conversas).map((c) => c.id)).toEqual(['c1', 'c2'])
    // o mesmo aviso de novo não duplica
    const de_novo = aplicaAviso(
      e,
      { tipo: 'mensagem', conversaId: 'c1', mensagem: mensagem('m1', 'agent', 'a1') },
      'eu',
      null,
    )
    expect(de_novo.mensagens.c1).toHaveLength(1)
  })

  test("my own message and the open conversation's do not count as unread; thread is left out", () => {
    const minha = aplicaAviso(
      base,
      { tipo: 'mensagem', conversaId: 'c1', mensagem: mensagem('m1', 'person', 'eu') },
      'eu',
      null,
    )
    expect(minha.conversas.find((c) => c.id === 'c1')?.naoLidas).toBe(0)
    const aberta = aplicaAviso(
      base,
      { tipo: 'mensagem', conversaId: 'c1', mensagem: mensagem('m2', 'agent', 'a1') },
      'eu',
      'c1',
    )
    expect(aberta.conversas.find((c) => c.id === 'c1')?.naoLidas).toBe(0)
    const thread = aplicaAviso(
      base,
      { tipo: 'mensagem', conversaId: 'c1', mensagem: mensagem('m3', 'agent', 'a1', 'm1') },
      'eu',
      null,
    )
    expect(thread.mensagens.c1).toHaveLength(0)
  })

  test('an archived or removed conversation leaves the list; a new one enters', () => {
    const fora = aplicaAviso(
      base,
      { tipo: 'conversa', conversa: { ...conversa('c1', 10), arquivada: true } },
      'eu',
      null,
    )
    expect(fora.conversas.map((c) => c.id)).toEqual(['c2'])
    const nova = aplicaAviso(base, { tipo: 'conversa', conversa: conversa('c3', 30) }, 'eu', null)
    expect(nova.conversas).toHaveLength(3)
  })
})
