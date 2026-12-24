import type { Id } from '@broto/types'

const MAX_RUNS = 2000

const SEEN = new Map<Id, { delivered: number; onTheWay: number }>()

export function sawScreen(runId: Id, at: number) {
  const v = SEEN.get(runId)
  if (v) {
    v.onTheWay = Math.max(v.onTheWay, at)
    return
  }
  if (SEEN.size >= MAX_RUNS) {
    const first = SEEN.keys().next().value
    if (first) SEEN.delete(first)
  }
  SEEN.set(runId, { delivered: 0, onTheWay: at })
}

export function modelReceivedScreen(runId: Id) {
  const v = SEEN.get(runId)
  if (v) v.delivered = v.onTheWay
}

export const lastSeen = (runId: Id) => SEEN.get(runId)?.delivered ?? 0
