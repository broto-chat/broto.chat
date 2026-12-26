import { type Department, type Id, policyOf, type TeamRole } from '@broto/types'
import { BaseDatabase } from '../base'
import type { Db } from '../index'
import { json, n, newId, toDepartment, toTeamRole } from '../lines'

export class Time extends BaseDatabase {
  teamRoles(workspaceId: Id): TeamRole[] {
    return this.all('SELECT * FROM team_roles WHERE workspace_id = ? ORDER BY created_at', workspaceId).map(
      toTeamRole,
    )
  }

  teamRole(id: Id): TeamRole | null {
    const l = this.um('SELECT * FROM team_roles WHERE id = ?', id)
    return l ? toTeamRole(l) : null
  }

  createTeamRole(workspaceId: Id, d: Pick<TeamRole, 'nome' | 'cor' | 'descricao' | 'permissoes'>): TeamRole {
    const id = newId()
    this.exec(
      'INSERT INTO team_roles (id, workspace_id, name, color, description, permissions, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      workspaceId,
      d.nome.trim(),
      d.cor,
      d.descricao,
      JSON.stringify(d.permissoes),
      Date.now(),
    )
    return this.teamRole(id) as TeamRole
  }

  updateTeamRole(id: Id, d: Partial<Pick<TeamRole, 'nome' | 'cor' | 'descricao' | 'permissoes'>>) {
    const c = this.teamRole(id)
    if (!c) return null
    this.exec(
      'UPDATE team_roles SET name = ?, color = ?, description = ?, permissions = ? WHERE id = ?',
      d.nome?.trim() || c.nome,
      d.cor ?? c.cor,
      d.descricao ?? c.descricao,
      JSON.stringify(d.permissoes ?? c.permissoes),
      id,
    )
    return this.teamRole(id)
  }

  deleteTeamRole(this: Db, workspaceId: Id, id: Id) {
    for (const m of this.members(workspaceId))
      if (m.cargos.includes(id))
        this.changeMemberRoles(
          workspaceId,
          m.id,
          m.cargos.filter((x) => x !== id),
        )
    this.exec('DELETE FROM team_roles WHERE id = ?', id)
  }

  departments(workspaceId: Id): Department[] {
    return this.all(
      'SELECT * FROM departments WHERE workspace_id = ? ORDER BY sort_order, created_at',
      workspaceId,
    ).map(toDepartment)
  }

  department(id: Id): Department | null {
    const l = this.um('SELECT * FROM departments WHERE id = ?', id)
    return l ? toDepartment(l) : null
  }

  createDepartment(
    workspaceId: Id,
    d: Pick<Department, 'nome' | 'cor'> & Partial<Pick<Department, 'responsavelId'>>,
  ): Department {
    const id = newId()
    const order = n(
      this.um(
        'SELECT coalesce(max(sort_order), -1) + 1 AS o FROM departments WHERE workspace_id = ?',
        workspaceId,
      )?.o,
    )
    this.exec(
      'INSERT INTO departments (id, workspace_id, name, color, owner_id, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      workspaceId,
      d.nome.trim(),
      d.cor,
      d.responsavelId ?? null,
      order,
      Date.now(),
    )
    return this.department(id) as Department
  }

  updateDepartment(
    id: Id,
    d: Partial<
      Pick<
        Department,
        'nome' | 'cor' | 'responsavelId' | 'substitutoId' | 'supervisorId' | 'ordem' | 'autonomia'
      >
    >,
  ) {
    const st = this.department(id)
    if (!st) return null
    const v = { ...st, ...d }
    this.exec(
      'UPDATE departments SET name = ?, color = ?, owner_id = ?, substitute_id = ?, supervisor_id = ?, sort_order = ?, autonomy = ? WHERE id = ?',
      v.nome.trim() || st.nome,
      v.cor,
      v.responsavelId,
      v.substitutoId,
      v.supervisorId,
      v.ordem,
      JSON.stringify(policyOf(v.autonomia)),
      id,
    )
    return this.department(id)
  }

  deleteDepartment(id: Id) {
    this.exec('UPDATE agents SET department_id = NULL WHERE department_id = ?', id)
    this.exec('DELETE FROM departments WHERE id = ?', id)
  }

  copy(destination: string) {
    this.sql.run(`VACUUM INTO '${destination.replaceAll("'", "''")}'`)
  }

  serverState<T>(key: string): { valor: T; em: number } | null {
    const l = this.um('SELECT value, updated_at FROM server_state WHERE key = ?', key)
    return l ? { valor: json<T>(l.value, null as T), em: n(l.updated_at) } : null
  }

  setServerState(key: string, value: unknown, inIn = Date.now()) {
    this.exec(
      `INSERT INTO server_state (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      key,
      JSON.stringify(value),
      inIn,
    )
  }
}
