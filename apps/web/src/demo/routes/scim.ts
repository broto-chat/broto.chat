import type { RequestRecord, ResponseRecord } from '../server'
import { newId, now, ws } from '../state'

let scimToken: { criadoEm: number; usadoEm: number | null } | null = null

export function scimRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  const m = p.metodo
  switch (r2) {
    case 'scim': {
      const url = `https://broto.exemplo.com/scim/v2/${ws.id}`
      if (!r3 && m === 'GET') return [200, { url, token: scimToken }]
      if (r3 === 'token' && m === 'POST') {
        scimToken = { criadoEm: now(), usadoEm: null }
        return [201, { token: `scim_demo_${newId('t')}`, url }]
      }
      if (r3 === 'token' && m === 'DELETE') {
        scimToken = null
        return [200, { ok: true }]
      }
      break
    }
  }
  return undefined
}
