import type { Banco } from '@broto/db'
import type { Workspace } from '@broto/tipos'
import { dominioDe } from './sso'

export const SEGREDO_SSO = 'sso:segredo'

export function workspacesDoDominio(db: Banco, email: string): Workspace[] {
  const d = dominioDe(email)
  if (!d) return []
  const dono = db.donoDoDominioSso(d)
  if (!dono) return []
  return db
    .workspacesComSso()
    .filter((w) => w.id === dono && w.ajustes.sso.ativo && w.ajustes.sso.dominios.includes(d))
}
