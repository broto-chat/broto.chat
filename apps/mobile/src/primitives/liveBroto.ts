import { createReactor, createScheduler, type ReactOptions, temperament } from '@broto/mascot/comportamento'
import { useSyncExternalStore } from 'react'

const reactor = createReactor()
export const scheduler = createScheduler()

export function react(agentId: string, reaction: string, options?: ReactOptions) {
  return reactor.reage(agentId, reaction, options)
}

export const registerBroto = reactor.registra
export const lastEvent = reactor.ultimoEvento
export { temperament as temperamento }

const screenSprouts = new Map<object, string>()
export function aliveMark(key: object, agentId: string) {
  screenSprouts.set(key, agentId)
  return () => screenSprouts.delete(key)
}

export function peek(origin: string) {
  const byAgent = new Map<string, object>()
  for (const [key, id] of screenSprouts) if (id !== origin && !byAgent.has(id)) byAgent.set(id, key)
  const list = [...byAgent]
  for (let i = 0; i < 2 && list.length; i++) {
    const [id, key] = list.splice(Math.floor(Math.random() * list.length), 1)[0] as [string, object]
    react(id, 'espiadinha', { prioridade: 'ocioso', so: key })
  }
}

export const AWAKE_MS = 15000
const awake = new Map<string, ReturnType<typeof setTimeout>>()
const listen = new Set<() => void>()
const notify = () => {
  for (const f of listen) f()
}

export function wake(agentId: string): boolean {
  const before = awake.get(agentId)
  if (before !== undefined) clearTimeout(before)
  awake.set(
    agentId,
    setTimeout(() => {
      awake.delete(agentId)
      notify()
    }, AWAKE_MS),
  )
  if (before === undefined) notify()
  return before === undefined
}

export function useAwake(agentId: string | undefined) {
  return useSyncExternalStore(
    (f) => {
      listen.add(f)
      return () => listen.delete(f)
    },
    () => (agentId ? awake.has(agentId) : false),
  )
}
