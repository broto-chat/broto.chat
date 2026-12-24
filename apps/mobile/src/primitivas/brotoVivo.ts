import { createReactor, createScheduler, type ReactOptions, temperament } from '@broto/mascote/comportamento'
import { useSyncExternalStore } from 'react'

const reator = createReactor()
export const agendador = createScheduler()

export function reage(agenteId: string, reacao: string, opcoes?: ReactOptions) {
  return reator.reage(agenteId, reacao, opcoes)
}

export const registraBroto = reator.registra
export const ultimoEvento = reator.ultimoEvento
export { temperament as temperamento }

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
