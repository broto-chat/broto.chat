import type { Department, Id, TeamRole } from '@broto/tipos'
import { BaseBanco } from '../base'
import type { Banco } from '../index'
import { json, n, novoId, paraCargoTime, paraSetor } from '../linhas'

export class Time extends BaseBanco {
  cargosTime(workspaceId: Id): TeamRole[] {
    return this.todos('SELECT * FROM team_roles WHERE workspace_id = ? ORDER BY created_at', workspaceId).map(
      paraCargoTime,
    )
  }

  cargoTime(id: Id): TeamRole | null {
    const l = this.um('SELECT * FROM team_roles WHERE id = ?', id)
    return l ? paraCargoTime(l) : null
  }

  criaCargoTime(workspaceId: Id, d: Pick<TeamRole, 'nome' | 'cor' | 'descricao' | 'permissoes'>): TeamRole {
    const id = novoId()
    this.roda(
      'INSERT INTO team_roles (id, workspace_id, name, color, description, permissions, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      workspaceId,
      d.nome.trim(),
      d.cor,
      d.descricao,
      JSON.stringify(d.permissoes),
      Date.now(),
    )
    return this.cargoTime(id) as TeamRole
  }

  atualizaCargoTime(id: Id, d: Partial<Pick<TeamRole, 'nome' | 'cor' | 'descricao' | 'permissoes'>>) {
    const c = this.cargoTime(id)
    if (!c) return null
    this.roda(
      'UPDATE team_roles SET name = ?, color = ?, description = ?, permissions = ? WHERE id = ?',
      d.nome?.trim() || c.nome,
      d.cor ?? c.cor,
      d.descricao ?? c.descricao,
      JSON.stringify(d.permissoes ?? c.permissoes),
      id,
    )
    return this.cargoTime(id)
  }

  apagaCargoTime(this: Banco, workspaceId: Id, id: Id) {
    for (const m of this.membros(workspaceId))
      if (m.cargos.includes(id))
        this.mudaCargosDoMembro(
          workspaceId,
          m.id,
          m.cargos.filter((x) => x !== id),
        )
    this.roda('DELETE FROM team_roles WHERE id = ?', id)
  }

  setores(workspaceId: Id): Department[] {
    return this.todos(
      'SELECT * FROM departments WHERE workspace_id = ? ORDER BY sort_order, created_at',
      workspaceId,
    ).map(paraSetor)
  }

  setor(id: Id): Department | null {
    const l = this.um('SELECT * FROM departments WHERE id = ?', id)
    return l ? paraSetor(l) : null
  }

  criaSetor(
    workspaceId: Id,
    d: Pick<Department, 'nome' | 'cor'> & Partial<Pick<Department, 'responsavelId'>>,
  ): Department {
    const id = novoId()
    const ordem = n(
      this.um(
        'SELECT coalesce(max(sort_order), -1) + 1 AS o FROM departments WHERE workspace_id = ?',
        workspaceId,
      )?.o,
    )
    this.roda(
      'INSERT INTO departments (id, workspace_id, name, color, owner_id, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      workspaceId,
      d.nome.trim(),
      d.cor,
      d.responsavelId ?? null,
      ordem,
      Date.now(),
    )
    return this.setor(id) as Department
  }

  atualizaSetor(
    id: Id,
    d: Partial<
      Pick<
        Department,
        'nome' | 'cor' | 'responsavelId' | 'substitutoId' | 'supervisorId' | 'ordem' | 'autonomia'
      >
    >,
  ) {
    const st = this.setor(id)
    if (!st) return null
    const v = { ...st, ...d }
    this.roda(
      'UPDATE departments SET name = ?, color = ?, owner_id = ?, substitute_id = ?, supervisor_id = ?, sort_order = ?, autonomy = ? WHERE id = ?',
      v.nome.trim() || st.nome,
      v.cor,
      v.responsavelId,
      v.substitutoId,
      v.supervisorId,
      v.ordem,
      JSON.stringify(v.autonomia),
      id,
    )
    return this.setor(id)
  }

  apagaSetor(id: Id) {
    this.roda('UPDATE agents SET department_id = NULL WHERE department_id = ?', id)
    this.roda('DELETE FROM departments WHERE id = ?', id)
  }

  copia(destino: string) {
    this.sql.run(`VACUUM INTO '${destino.replaceAll("'", "''")}'`)
  }

  estadoServidor<T>(chave: string): { valor: T; em: number } | null {
    const l = this.um('SELECT value, updated_at FROM server_state WHERE key = ?', chave)
    return l ? { valor: json<T>(l.value, null as T), em: n(l.updated_at) } : null
  }

  defineEstadoServidor(chave: string, valor: unknown, em = Date.now()) {
    this.roda(
      `INSERT INTO server_state (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      chave,
      JSON.stringify(valor),
      em,
    )
  }
}
