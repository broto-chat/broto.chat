import {
  type Id,
  type Role,
  type Scope,
  type TeamMember,
  type Workspace,
  type WorkspaceSettings,
  workspacePolicyOf,
} from '@broto/types'
import { BaseDatabase } from '../base'
import type { Db } from '../index'
import { json, n, or, s, toWorkspace } from '../lines'

export class Sso extends BaseDatabase {
  ssoAccount(workspaceId: Id, personId: Id) {
    const l = this.um(
      'SELECT * FROM sso_accounts WHERE workspace_id = ? AND person_id = ?',
      workspaceId,
      personId,
    )
    return l ? { origem: s(l.source), sujeito: s(l.subject), dona: n(l.is_owner) === 1 } : null
  }

  ssoPerson(workspaceId: Id, origin: string, subject: string): Id | null {
    if (!origin || !subject) return null
    const l = this.um(
      'SELECT person_id FROM sso_accounts WHERE workspace_id = ? AND source = ? AND subject = ?',
      workspaceId,
      origin,
      subject,
    )
    return l ? s(l.person_id) : null
  }

  enableSso(workspaceId: Id, personId: Id, d: { origem: string; sujeito: string; dona: boolean }) {
    this.sql.transaction(() => {
      this.exec(
        "UPDATE sso_accounts SET source = '', subject = '' WHERE workspace_id = ? AND source = ? AND subject = ? AND person_id <> ?",
        workspaceId,
        d.origem,
        d.sujeito,
        personId,
      )
      this.exec(
        `INSERT INTO sso_accounts (workspace_id, person_id, source, subject, is_owner, created_at) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (workspace_id, person_id) DO UPDATE SET source = excluded.source,
          subject = excluded.subject, is_owner = max(is_owner, excluded.is_owner)`,
        workspaceId,
        personId,
        d.origem,
        d.sujeito,
        d.dona ? 1 : 0,
        Date.now(),
      )
    })()
  }

  releaseSsoAccounts(workspaceId: Id) {
    this.exec('UPDATE sso_accounts SET is_owner = 0 WHERE workspace_id = ?', workspaceId)
  }

  ssoDomain(workspaceId: Id, domain: string, newToken: () => string) {
    const d = domain.trim().toLowerCase()
    let l = this.um('SELECT * FROM sso_domains WHERE workspace_id = ? AND domain = ?', workspaceId, d)
    if (!l) {
      this.exec('INSERT INTO sso_domains VALUES (?, ?, ?, NULL)', workspaceId, d, newToken())
      l = this.um('SELECT * FROM sso_domains WHERE workspace_id = ? AND domain = ?', workspaceId, d)
    }
    return { dominio: d, token: s(l?.token), provado: or<number>(l?.proven_at) !== null }
  }

  ssoDomainProof(workspaceId: Id, domain: string): boolean {
    const d = domain.trim().toLowerCase()
    const owner = this.ssoDomainOwner(d)
    if (owner && owner !== workspaceId) return false
    try {
      this.exec(
        'UPDATE sso_domains SET proven_at = coalesce(proven_at, ?) WHERE workspace_id = ? AND domain = ?',
        Date.now(),
        workspaceId,
        d,
      )
    } catch {
      return false
    }
    return this.ssoDomainOwner(d) === workspaceId
  }

  provenDomainsSso(): { workspaceId: Id; dominio: string; token: string }[] {
    return this.all('SELECT workspace_id, domain, token FROM sso_domains WHERE proven_at IS NOT NULL').map(
      (l) => ({ workspaceId: s(l.workspace_id), dominio: s(l.domain), token: s(l.token) }),
    )
  }

  dropSsoDomainProof(workspaceId: Id, domain: string) {
    this.exec(
      'UPDATE sso_domains SET proven_at = NULL WHERE workspace_id = ? AND domain = ?',
      workspaceId,
      domain.trim().toLowerCase(),
    )
  }

  ssoDomainOwner(domain: string): Id | null {
    const l = this.um(
      'SELECT workspace_id FROM sso_domains WHERE domain = ? AND proven_at IS NOT NULL',
      domain.trim().toLowerCase(),
    )
    return l ? s(l.workspace_id) : null
  }

  dropSsoDomains(workspaceId: Id, stay: string[]) {
    const keep = new Set(stay.map((x) => x.trim().toLowerCase()))
    for (const l of this.all('SELECT domain FROM sso_domains WHERE workspace_id = ?', workspaceId))
      if (!keep.has(s(l.domain)))
        this.exec('DELETE FROM sso_domains WHERE workspace_id = ? AND domain = ?', workspaceId, s(l.domain))
  }

  workspacesWithSso(): Workspace[] {
    return this.all("SELECT * FROM workspaces WHERE json_extract(settings, '$.sso.ativo') = 1").map(
      toWorkspace,
    )
  }

  workspacesOf(personId: Id): (Workspace & { cargo: Role })[] {
    return this.all(
      'SELECT w.*, m.role FROM workspaces w JOIN members m ON m.workspace_id = w.id WHERE m.person_id = ? ORDER BY w.created_at',
      personId,
    ).map((l) => ({ ...toWorkspace(l), cargo: s(l.role) as Role }))
  }

  allWorkspaces(): Workspace[] {
    return this.all('SELECT * FROM workspaces').map(toWorkspace)
  }

  role(workspaceId: Id, personId: Id): Role | null {
    const l = this.um(
      'SELECT role FROM members WHERE workspace_id = ? AND person_id = ?',
      workspaceId,
      personId,
    )
    return l ? (s(l.role) as Role) : null
  }

  updateWorkspace(this: Db, id: Id, data: { nome?: string; ajustes?: Partial<WorkspaceSettings> }) {
    const w = this.workspace(id)
    if (!w) return null
    const name = data.nome?.trim() || w.nome
    const merged = { ...w.ajustes, ...data.ajustes }
    const settings = { ...merged, autonomia: workspacePolicyOf(merged.autonomia) }
    this.exec('UPDATE workspaces SET name = ?, settings = ? WHERE id = ?', name, JSON.stringify(settings), id)
    return this.workspace(id)
  }

  members(workspaceId: Id): TeamMember[] {
    return this.all(
      'SELECT p.id, p.name, p.email, m.role, m.team_roles, m.departments, m.scope FROM members m JOIN people p ON p.id = m.person_id WHERE m.workspace_id = ? ORDER BY p.name',
      workspaceId,
    ).map((l) => ({
      id: s(l.id),
      nome: s(l.name),
      email: s(l.email),
      cargo: s(l.role) as Role,
      cargos: json<Id[]>(l.team_roles, []),
      setores: json<Id[]>(l.departments, []),
      escopo: (or(l.scope) as Scope | null) ?? null,
    }))
  }

  member(workspaceId: Id, personId: Id): TeamMember | null {
    return this.members(workspaceId).find((m) => m.id === personId) ?? null
  }

  changeMemberView(workspaceId: Id, personId: Id, d: { setores?: Id[]; escopo?: Scope | null }) {
    const m = this.member(workspaceId, personId)
    if (!m) return null
    this.exec(
      'UPDATE members SET departments = ?, scope = ? WHERE workspace_id = ? AND person_id = ?',
      JSON.stringify([...new Set(d.setores ?? m.setores)]),
      d.escopo === undefined ? m.escopo : d.escopo,
      workspaceId,
      personId,
    )
    return this.member(workspaceId, personId)
  }

  changeMemberRoles(workspaceId: Id, personId: Id, roles: Id[]) {
    this.exec(
      'UPDATE members SET team_roles = ? WHERE workspace_id = ? AND person_id = ?',
      JSON.stringify([...new Set(roles)]),
      workspaceId,
      personId,
    )
  }
}
