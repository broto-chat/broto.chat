import type { Agent, Approval, Conversation, Message, Notice, Person, Task } from '@broto/types'
import { useSyncExternalStore } from 'react'
import type { Client } from './api'

export interface State {
  carregando: boolean
  cliente: Client | null
  workspaceId: string | null
  pessoa: Person | null
  nomeDoTime: string
  agentes: Agent[]
  conversas: Conversation[]
  aprovacoes: Approval[]
  tarefas: Task[]
  mensagens: Record<string, Message[]>
  aoVivo: boolean
}

const initial: State = {
  carregando: true,
  cliente: null,
  workspaceId: null,
  pessoa: null,
  nomeDoTime: '',
  agentes: [],
  conversas: [],
  aprovacoes: [],
  tarefas: [],
  mensagens: {},
  aoVivo: false,
}

let current = initial
const listeners = new Set<() => void>()

export function change(f: (e: State) => State) {
  current = f(current)
  for (const o of listeners) o()
}

export const readState = () => current
export const zera = () => change(() => ({ ...initial, carregando: false }))

export function useAppState<T>(selector: (e: State) => T): T {
  return useSyncExternalStore(
    (o) => {
      listeners.add(o)
      return () => listeners.delete(o)
    },
    () => selector(current),
    () => selector(current),
  )
}

const swap = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]

export function applyNotice(e: State, a: Notice, eu: string | null, openItem: string | null): State {
  switch (a.tipo) {
    case 'mensagem': {
      const m = a.mensagem
      const list = e.mensagens[a.conversaId]
      const messages =
        list && !m.threadId && !list.some((x) => x.id === m.id)
          ? { ...e.mensagens, [a.conversaId]: [...list, m] }
          : e.mensagens
      const my = m.autorTipo === 'person' && m.autorId === eu
      const conversations = e.conversas.map((c) =>
        c.id === a.conversaId && !m.threadId
          ? {
              ...c,
              ultimaEm: m.criadoEm,
              previa: { texto: m.texto, autorTipo: m.autorTipo, autorId: m.autorId },
              naoLidas: my || openItem === c.id ? 0 : (c.naoLidas ?? 0) + 1,
            }
          : c,
      )
      return { ...e, mensagens: messages, conversas: conversations }
    }
    case 'mensagem-alterada': {
      const list = e.mensagens[a.conversaId]
      if (!list) return e
      return {
        ...e,
        mensagens: {
          ...e.mensagens,
          [a.conversaId]: list.map((x) => (x.id === a.mensagem.id ? a.mensagem : x)),
        },
      }
    }
    case 'conversa':
      return {
        ...e,
        conversas:
          a.removida || a.conversa.arquivada
            ? e.conversas.filter((c) => c.id !== a.conversa.id)
            : swap(e.conversas, a.conversa),
      }
    case 'agente':
      return { ...e, agentes: swap(e.agentes, a.agente) }
    case 'aprovacao':
      return { ...e, aprovacoes: swap(e.aprovacoes, a.aprovacao) }
    case 'tarefa':
      return {
        ...e,
        tarefas: a.tarefa.arquivada
          ? e.tarefas.filter((t) => t.id !== a.tarefa.id)
          : swap(e.tarefas, a.tarefa),
      }
    default:
      return e
  }
}

export const inOrder = (cs: Conversation[]) =>
  [...cs].filter((c) => !c.arquivada).sort((a, b) => (b.ultimaEm ?? b.criadoEm) - (a.ultimaEm ?? a.criadoEm))
