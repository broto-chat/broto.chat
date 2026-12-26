import type { Id, Memory, Skill } from '@broto/types'
import { BaseDatabase } from '../base'
import { newId, toMemory, toSkill } from '../lines'

export class Skills extends BaseDatabase {
  createMemory(
    d: Pick<Memory, 'workspaceId' | 'agenteId' | 'texto' | 'origem'> &
      Partial<Pick<Memory, 'estado' | 'createdBy'>>,
  ) {
    const id = newId()
    this.exec(
      'INSERT INTO memories (id, workspace_id, agent_id, text, source, state, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      d.workspaceId,
      d.agenteId,
      d.texto.trim(),
      d.origem,
      d.estado ?? 'active',
      Date.now(),
      d.createdBy ?? null,
    )
    return this.memory(id) as Memory
  }

  imported(workspaceId: Id, personId: Id, app: string, ref: string) {
    const m = new Map<string, { alvoId: Id; impressao: string; adotado: boolean }>()
    for (const l of this.all(
      'SELECT type, key, target_id, fingerprint, adopted FROM imports WHERE workspace_id = ? AND person_id = ? AND source_app = ? AND source_ref = ?',
      workspaceId,
      personId,
      app,
      ref,
    ) as { type: string; key: string; target_id: string; fingerprint: string; adopted: number }[])
      m.set(`${l.type}:${l.key}`, { alvoId: l.target_id, impressao: l.fingerprint, adotado: l.adopted === 1 })
    return m
  }

  importedMark(d: {
    workspaceId: Id
    pessoaId: Id
    app: string
    ref: string
    tipo: string
    chave: string
    alvoId: Id
    impressao: string
    adotado?: boolean
  }) {
    this.exec(
      `INSERT INTO imports (workspace_id, person_id, source_app, source_ref, type, key, target_id, fingerprint, adopted, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (workspace_id, person_id, source_app, source_ref, type, key)
       DO UPDATE SET target_id = excluded.target_id, fingerprint = excluded.fingerprint, adopted = excluded.adopted`,
      d.workspaceId,
      d.pessoaId,
      d.app,
      d.ref,
      d.tipo,
      d.chave,
      d.alvoId,
      d.impressao,
      d.adotado ? 1 : 0,
      Date.now(),
    )
  }

  importedPackages(workspaceId: Id) {
    return this.all(
      `SELECT source_app AS app, source_ref AS ref, type, COUNT(*) AS n, MAX(created_at) AS at
       FROM imports WHERE workspace_id = ? AND adopted = 0 GROUP BY source_app, source_ref, type`,
      workspaceId,
    ) as { app: string; ref: string; tipo: string; n: number; em: number }[]
  }

  memory(id: Id): Memory | null {
    const l = this.um('SELECT * FROM memories WHERE id = ?', id)
    return l ? toMemory(l) : null
  }

  memories(agentId: Id, state?: Memory['estado']): Memory[] {
    return this.all(
      `SELECT * FROM memories WHERE agent_id = ? ${state ? 'AND state = ?' : ''} ORDER BY created_at`,
      ...(state ? [agentId, state] : [agentId]),
    ).map(toMemory)
  }

  suggestedMemories(workspaceId: Id): Memory[] {
    return this.all(
      "SELECT * FROM memories WHERE workspace_id = ? AND state = 'suggested' ORDER BY created_at",
      workspaceId,
    ).map(toMemory)
  }

  updateMemory(id: Id, d: Partial<Pick<Memory, 'texto' | 'estado'>>) {
    const m = this.memory(id)
    if (!m) return null
    this.exec(
      'UPDATE memories SET text = ?, state = ? WHERE id = ?',
      d.texto ?? m.texto,
      d.estado ?? m.estado,
      id,
    )
    return this.memory(id)
  }

  deleteMemory(id: Id) {
    this.exec('DELETE FROM memories WHERE id = ?', id)
  }

  createSkill(
    d: Pick<Skill, 'workspaceId' | 'nome' | 'titulo' | 'instrucao'> &
      Partial<Pick<Skill, 'agenteId' | 'descricao' | 'origem'>>,
  ) {
    const id = newId()
    const now = Date.now()
    this.exec(
      `INSERT INTO skills (id, workspace_id, agent_id, name, title, description, instruction, created_at, updated_at,
        source_repo, source_path, source_commit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.agenteId ?? null,
      d.nome,
      d.titulo.trim(),
      d.descricao ?? '',
      d.instrucao,
      now,
      now,
      d.origem?.repositorio ?? null,
      d.origem?.caminho ?? null,
      d.origem?.commit ?? null,
    )
    return this.skill(id) as Skill
  }

  skill(id: Id): Skill | null {
    const l = this.um('SELECT * FROM skills WHERE id = ?', id)
    return l ? toSkill(l) : null
  }

  skillByName(workspaceId: Id, name: string, includeProposals = false): Skill | null {
    const l = this.um('SELECT * FROM skills WHERE workspace_id = ? AND name = ?', workspaceId, name)
    const h = l ? toSkill(l) : null
    return h && (includeProposals || h.estado !== 'proposed') ? h : null
  }

  skills(workspaceId: Id, includeProposals = false): Skill[] {
    return this.all('SELECT * FROM skills WHERE workspace_id = ? ORDER BY uses DESC, title', workspaceId)
      .map(toSkill)
      .filter((h) => includeProposals || h.estado !== 'proposed')
  }
}
