import type { Id } from '@broto/types'

const MAX_ENTRIES = 2000

const DELIVERED = new Map<string, number>()
const ON_THE_WAY = new Map<Id, Map<string, number>>()

function put<K, V>(map: Map<K, V>, key: K, value: V) {
  map.delete(key)
  map.set(key, value)
  if (map.size <= MAX_ENTRIES) return
  const first = map.keys().next()
  if (!first.done) map.delete(first.value)
}

export function sawScreen(runId: Id, key: string, at: number) {
  const views = ON_THE_WAY.get(runId) ?? new Map<string, number>()
  views.set(key, Math.max(views.get(key) ?? 0, at))
  put(ON_THE_WAY, runId, views)
}

export function modelReceivedScreen(runId: Id) {
  for (const [key, at] of ON_THE_WAY.get(runId) ?? [])
    put(DELIVERED, key, Math.max(DELIVERED.get(key) ?? 0, at))
  ON_THE_WAY.delete(runId)
}

export const lastSeen = (key: string) => DELIVERED.get(key) ?? 0
