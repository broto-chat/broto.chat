import { DEFAULT_PREFERENCES, type Preferences } from '@broto/types'
import type { RequestRecord, ResponseRecord } from '../server'

let preferences: Preferences = structuredClone(DEFAULT_PREFERENCES)

export function preferencesRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'preferencias':
      if (m === 'PUT') preferences = b as unknown as Preferences
      return [200, preferences]
  }
  return undefined
}
