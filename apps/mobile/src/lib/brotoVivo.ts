import {
  criarAgendador,
  criarEventos,
  criarReator,
  type OpcoesReage,
  temperamento,
} from '@broto/mascote/comportamento'
import type { Aviso } from '@broto/tipos'
import { useSyncExternalStore } from 'react'
import { leEstado } from '../cliente/estado'

const reator = criarReator()
export const agendador = criarAgendador()

export function reage(agenteId: string, reacao: string, opcoes?: OpcoesReage) {
  return reator.reage(agenteId, reacao, opcoes)
}

export const registraBroto = reator.registra
export const ultimoEvento = reator.ultimoEvento
export { temperamento }

const brotosNaTela = new Map<object, string>()
export function marcaVivo(chave: object, agenteId: string) {
  brotosNaTela.set(chave, agenteId)
  return () => brotosNaTela.delete(chave)
}

export function espiadinha(origem: string) {
  const porAgente = new Map<string, object>()
  for (const [chave, id] of brotosNaTela) if (id !== origem && !porAgente.has(id)) porAgente.set(id, chave)
  const lista = [...porAgente]
  for (let i = 0; i < 2 && lista.length; i++) {
    const [id, chave] = lista.splice(Math.floor(Math.random() * lista.length), 1)[0] as [string, object]
    reage(id, 'espiadinha', { prioridade: 'ocioso', so: chave })
  }
}

let aberta: string | null = null
const eventos = criarEventos({
  reage: (agenteId, reacao) => reage(agenteId, reacao),
  espia: espiadinha,
  aberta: () => aberta,
  conversa: (id) => leEstado().conversas.find((c) => c.id === id),
})

export function reageAoAviso(a: Aviso, conversaAberta: string | null) {
  aberta = conversaAberta
  eventos.processa(a)
}

export const ACORDADO_MS = 15000
const acordados = new Map<string, ReturnType<typeof setTimeout>>()
const ouvem = new Set<() => void>()
const avisa = () => {
  for (const f of ouvem) f()
}

export function acorda(agenteId: string): boolean {
  const antes = acordados.get(agenteId)
  if (antes !== undefined) clearTimeout(antes)
  acordados.set(
    agenteId,
    setTimeout(() => {
      acordados.delete(agenteId)
      avisa()
    }, ACORDADO_MS),
  )
  if (antes === undefined) avisa()
  return antes === undefined
}

export function useAcordado(agenteId: string | undefined) {
  return useSyncExternalStore(
    (f) => {
      ouvem.add(f)
      return () => ouvem.delete(f)
    },
    () => (agenteId ? acordados.has(agenteId) : false),
  )
}
