import type { AjustesWorkspace, Cargo, Escopo, Id, MembroEquipe, Workspace } from '@broto/tipos'
import { BaseBanco } from '../base'
import type { Banco } from '../index'
import { json, n, ou, paraWorkspace, s } from '../linhas'

export class Sso extends BaseBanco {
  contaSso(workspaceId: Id, pessoaId: Id) {
    const l = this.um(
      'SELECT * FROM sso_accounts WHERE workspace_id = ? AND person_id = ?',
      workspaceId,
      pessoaId,
    )
    return l ? { origem: s(l.source), sujeito: s(l.subject), dona: n(l.is_owner) === 1 } : null
  }

  pessoaDoSso(workspaceId: Id, origem: string, sujeito: string): Id | null {
    if (!origem || !sujeito) return null
    const l = this.um(
      'SELECT person_id FROM sso_accounts WHERE workspace_id = ? AND source = ? AND subject = ?',
      workspaceId,
      origem,
      sujeito,
    )
    return l ? s(l.person_id) : null
  }

  ligaSso(workspaceId: Id, pessoaId: Id, d: { origem: string; sujeito: string; dona: boolean }) {
    this.sql.transaction(() => {
      this.roda(
        "UPDATE sso_accounts SET source = '', subject = '' WHERE workspace_id = ? AND source = ? AND subject = ? AND person_id <> ?",
        workspaceId,
        d.origem,
        d.sujeito,
        pessoaId,
      )
      this.roda(
        `INSERT INTO sso_accounts (workspace_id, person_id, source, subject, is_owner, created_at) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (workspace_id, person_id) DO UPDATE SET source = excluded.source,
          subject = excluded.subject, is_owner = max(is_owner, excluded.is_owner)`,
        workspaceId,
        pessoaId,
        d.origem,
        d.sujeito,
        d.dona ? 1 : 0,
        Date.now(),
      )
    })()
  }

  dominioSso(workspaceId: Id, dominio: string, tokenNovo: () => string) {
    const d = dominio.trim().toLowerCase()
    let l = this.um('SELECT * FROM sso_domains WHERE workspace_id = ? AND domain = ?', workspaceId, d)
    if (!l) {
      this.roda('INSERT INTO sso_domains VALUES (?, ?, ?, NULL)', workspaceId, d, tokenNovo())
      l = this.um('SELECT * FROM sso_domains WHERE workspace_id = ? AND domain = ?', workspaceId, d)
    }
    return { dominio: d, token: s(l?.token), provado: ou<number>(l?.proven_at) !== null }
  }

  provaDominioSso(workspaceId: Id, dominio: string): boolean {
    const d = dominio.trim().toLowerCase()
    const dono = this.donoDoDominioSso(d)
    if (dono && dono !== workspaceId) return false
    try {
      this.roda(
        'UPDATE sso_domains SET proven_at = coalesce(proven_at, ?) WHERE workspace_id = ? AND domain = ?',
        Date.now(),
        workspaceId,
        d,
      )
    } catch {
      return false
    }
    return this.donoDoDominioSso(d) === workspaceId
  }

  dominiosProvadosSso(): { workspaceId: Id; dominio: string; token: string }[] {
    return this.todos('SELECT workspace_id, domain, token FROM sso_domains WHERE proven_at IS NOT NULL').map(
      (l) => ({ workspaceId: s(l.workspace_id), dominio: s(l.domain), token: s(l.token) }),
    )
  }

  soltaProvaDominioSso(workspaceId: Id, dominio: string) {
    this.roda(
      'UPDATE sso_domains SET proven_at = NULL WHERE workspace_id = ? AND domain = ?',
      workspaceId,
      dominio.trim().toLowerCase(),
    )
  }

  donoDoDominioSso(dominio: string): Id | null {
    const l = this.um(
      'SELECT workspace_id FROM sso_domains WHERE domain = ? AND proven_at IS NOT NULL',
      dominio.trim().toLowerCase(),
    )
    return l ? s(l.workspace_id) : null
  }

  soltaDominiosSso(workspaceId: Id, ficam: string[]) {
    const manter = new Set(ficam.map((x) => x.trim().toLowerCase()))
    for (const l of this.todos('SELECT domain FROM sso_domains WHERE workspace_id = ?', workspaceId))
      if (!manter.has(s(l.domain)))
        this.roda('DELETE FROM sso_domains WHERE workspace_id = ? AND domain = ?', workspaceId, s(l.domain))
  }

  workspacesComSso(): Workspace[] {
    return this.todos("SELECT * FROM workspaces WHERE json_extract(settings, '$.sso.ativo') = 1").map(
      paraWorkspace,
    )
  }

  workspacesDe(pessoaId: Id): (Workspace & { cargo: Cargo })[] {
    return this.todos(
      'SELECT w.*, m.role FROM workspaces w JOIN members m ON m.workspace_id = w.id WHERE m.person_id = ? ORDER BY w.created_at',
      pessoaId,
    ).map((l) => ({ ...paraWorkspace(l), cargo: s(l.role) as Cargo }))
  }

  todosWorkspaces(): Workspace[] {
    return this.todos('SELECT * FROM workspaces').map(paraWorkspace)
  }

  cargo(workspaceId: Id, pessoaId: Id): Cargo | null {
    const l = this.um(
      'SELECT role FROM members WHERE workspace_id = ? AND person_id = ?',
      workspaceId,
      pessoaId,
    )
    return l ? (s(l.role) as Cargo) : null
  }

  atualizaWorkspace(this: Banco, id: Id, dados: { nome?: string; ajustes?: Partial<AjustesWorkspace> }) {
    const w = this.workspace(id)
    if (!w) return null
    const nome = dados.nome?.trim() || w.nome
    const ajustes = { ...w.ajustes, ...dados.ajustes }
    this.roda('UPDATE workspaces SET name = ?, settings = ? WHERE id = ?', nome, JSON.stringify(ajustes), id)
    return this.workspace(id)
  }

  membros(workspaceId: Id): MembroEquipe[] {
    return this.todos(
      'SELECT p.id, p.name, p.email, m.role, m.team_roles, m.departments, m.scope FROM members m JOIN people p ON p.id = m.person_id WHERE m.workspace_id = ? ORDER BY p.name',
      workspaceId,
    ).map((l) => ({
      id: s(l.id),
      nome: s(l.name),
      email: s(l.email),
      cargo: s(l.role) as Cargo,
      cargos: json<Id[]>(l.team_roles, []),
      setores: json<Id[]>(l.departments, []),
      escopo: (ou(l.scope) as Escopo | null) ?? null,
    }))
  }

  membro(workspaceId: Id, pessoaId: Id): MembroEquipe | null {
    return this.membros(workspaceId).find((m) => m.id === pessoaId) ?? null
  }

  mudaVisaoDoMembro(workspaceId: Id, pessoaId: Id, d: { setores?: Id[]; escopo?: Escopo | null }) {
    const m = this.membro(workspaceId, pessoaId)
    if (!m) return null
    this.roda(
      'UPDATE members SET departments = ?, scope = ? WHERE workspace_id = ? AND person_id = ?',
      JSON.stringify([...new Set(d.setores ?? m.setores)]),
      d.escopo === undefined ? m.escopo : d.escopo,
      workspaceId,
      pessoaId,
    )
    return this.membro(workspaceId, pessoaId)
  }

  mudaCargosDoMembro(workspaceId: Id, pessoaId: Id, cargos: Id[]) {
    this.roda(
      'UPDATE members SET team_roles = ? WHERE workspace_id = ? AND person_id = ?',
      JSON.stringify([...new Set(cargos)]),
      workspaceId,
      pessoaId,
    )
  }
}
