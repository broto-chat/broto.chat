import { exampleHousekeeping } from '../housekeeping'
import type { RequestRecord, ResponseRecord } from '../server'
import { agents } from '../state'

export function housekeepingRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'zeladoria':
      return [200, exampleHousekeeping(m, b, agents)]
  }
  return undefined
}
