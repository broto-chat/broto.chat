import type { Db } from '@broto/db'
import type { Workspace } from '@broto/types'
import { domainOf } from './sso'

export const SSO_SECRET = 'sso:segredo'

export function domainWorkspaces(db: Db, email: string): Workspace[] {
  const d = domainOf(email)
  if (!d) return []
  const owner = db.ssoDomainOwner(d)
  if (!owner) return []
  return db
    .workspacesWithSso()
    .filter((w) => w.id === owner && w.ajustes.sso.ativo && w.ajustes.sso.dominios.includes(d))
}
