import type { Db } from '@broto/db'
import type { Id } from '@broto/types'

export function ownsServer(db: Db, personId: Id) {
  const first = db.allWorkspaces().sort((a, b) => a.criadoEm - b.criadoEm)[0]
  return Boolean(first) && db.role(first?.id ?? '', personId) === 'owner'
}

export const serverOwnersWorkspace = (db: Db, ws: Id) =>
  db.members(ws).some((m) => m.cargo === 'owner' && ownsServer(db, m.id))
