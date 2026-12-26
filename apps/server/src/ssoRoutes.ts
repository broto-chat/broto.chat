import type { Db } from '@broto/db'
import type { Workspace } from '@broto/types'
import { mustConnectAgain } from './loginProvider'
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

export function workspacesRequiringCompanyLogin(db: Db, email: string): Workspace[] {
  const required = domainWorkspaces(db, email).filter((w) => w.ajustes.sso.exigir)
  const person = required.length ? db.personByEmail(email) : null
  if (!person) return required
  return required.filter((w) => !mustConnectAgain(w.ajustes.sso, db.ssoAccount(w.id, person.id)))
}
