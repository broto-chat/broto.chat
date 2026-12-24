import type { Db } from '@broto/db'
import type { Id, Person } from '@broto/types'
import type { Context } from 'hono'
import { requestPerson } from '../auth'
import { RequestError } from './request'

export function ownsServer(db: Db, personId: Id): boolean {
  const first = db.allWorkspaces().sort((a, b) => a.criadoEm - b.criadoEm)[0]
  return !!first && db.role(first.id, personId) === 'owner'
}

export function requireServerOwner(c: Context, db: Db, refusal: string): Person {
  const p = requestPerson(c, db)
  if (!p) throw new RequestError(401, 'Sign in to your account.')
  if (!ownsServer(db, p.id)) throw new RequestError(403, refusal)
  return p
}

export const serverOwnersWorkspace = (db: Db, ws: Id): boolean =>
  db.members(ws).some((m) => m.cargo === 'owner' && ownsServer(db, m.id))
