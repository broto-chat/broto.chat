import type { Agent, Approval, Conversation, Message, Notice, Person, Task } from '@broto/types'
import { useSyncExternalStore } from 'react'
import type { Cliente } from './api'

export interface Estado {
  carregando: boolean
  cliente: Cliente | null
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

const inicial: Estado = {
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

let atual = inicial
const ouvintes = new Set<() => void>()

export function muda(f: (e: Estado) => Estado) {
  atual = f(atual)
  for (const o of ouvintes) o()
}

export const leEstado = () => atual
export const zera = () => muda(() => ({ ...inicial, carregando: false }))

export function useEstado<T>(seletor: (e: Estado) => T): T {
  return useSyncExternalStore(
    (o) => {
      ouvintes.add(o)
      return () => ouvintes.delete(o)
    },
    () => seletor(atual),
    () => seletor(atual),
  )
}

const troca = <T extends { id: string }>(lista: T[], item: T) =>
  lista.some((x) => x.id === item.id) ? lista.map((x) => (x.id === item.id ? item : x)) : [...lista, item]

export function aplicaAviso(e: Estado, a: Notice, eu: string | null, aberta: string | null): Estado {
  switch (a.tipo) {
    case 'mensagem': {
      const m = a.mensagem
      const lista = e.mensagens[a.conversaId]
      const mensagens =
        lista && !m.threadId && !lista.some((x) => x.id === m.id)
          ? { ...e.mensagens, [a.conversaId]: [...lista, m] }
          : e.mensagens
      const minha = m.autorTipo === 'person' && m.autorId === eu
      const conversas = e.conversas.map((c) =>
        c.id === a.conversaId && !m.threadId
          ? {
              ...c,
              ultimaEm: m.criadoEm,
              previa: { texto: m.texto, autorTipo: m.autorTipo, autorId: m.autorId },
              naoLidas: minha || aberta === c.id ? 0 : (c.naoLidas ?? 0) + 1,
            }
          : c,
      )
      return { ...e, mensagens, conversas }
    }
    case 'mensagem-alterada': {
      const lista = e.mensagens[a.conversaId]
      if (!lista) return e
      return {
        ...e,
        mensagens: {
          ...e.mensagens,
          [a.conversaId]: lista.map((x) => (x.id === a.mensagem.id ? a.mensagem : x)),
        },
      }
    }
    case 'conversa':
      return {
        ...e,
        conversas:
          a.removida || a.conversa.arquivada
            ? e.conversas.filter((c) => c.id !== a.conversa.id)
            : troca(e.conversas, a.conversa),
      }
    case 'agente':
      return { ...e, agentes: troca(e.agentes, a.agente) }
    case 'aprovacao':
      return { ...e, aprovacoes: troca(e.aprovacoes, a.aprovacao) }
    case 'tarefa':
      return {
        ...e,
        tarefas: a.tarefa.arquivada
          ? e.tarefas.filter((t) => t.id !== a.tarefa.id)
          : troca(e.tarefas, a.tarefa),
      }
    default:
      return e
  }
}

export const emOrdem = (cs: Conversation[]) =>
  [...cs].filter((c) => !c.arquivada).sort((a, b) => (b.ultimaEm ?? b.criadoEm) - (a.ultimaEm ?? a.criadoEm))
