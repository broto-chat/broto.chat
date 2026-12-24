import type { RequestRecord, ResponseRecord } from '../server'
import { events } from '../state'

export function auditRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2] = p.partes
  switch (r2) {
    case 'auditoria': {
      const since = Number(p.busca.get('desde')) || 0
      const until = Number(p.busca.get('ate')) || Number.POSITIVE_INFINITY
      const actor = p.busca.get('ator')
      return [
        200,
        events
          .filter((e) => e.criadoEm >= since && e.criadoEm < until && (!actor || e.atorId === actor))
          .slice(0, 300),
      ]
    }
  }
  return undefined
}
