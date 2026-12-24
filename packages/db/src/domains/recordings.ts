import {
  EXPIRE_RECORDING_MS,
  type Id,
  type RecordedStep,
  type Recording,
  type Skill,
  type WikiPage,
} from '@broto/types'
import { BaseDatabase } from '../base'
import type { Db } from '../index'
import { n, newId, s, toPage } from '../lines'

export class Recordings extends BaseDatabase {
  createRecording(d: { workspaceId: Id; pessoaId: Id; titulo: string; passos: RecordedStep[] }): Recording {
    const id = newId()
    const now = Date.now()
    this.exec(
      'INSERT INTO recordings (id, workspace_id, person_id, title, steps, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      d.workspaceId,
      d.pessoaId,
      d.titulo,
      JSON.stringify(d.passos),
      now,
      now + EXPIRE_RECORDING_MS,
    )
    return this.recording(id) as Recording
  }

  expireRecordings(now = Date.now()): { id: Id; workspaceId: Id }[] {
    const expired = this.all('SELECT id, workspace_id FROM recordings WHERE expires_at <= ?', now).map(
      (l) => ({
        id: s(l.id),
        workspaceId: s(l.workspace_id),
      }),
    )
    if (expired.length) this.exec('DELETE FROM recordings WHERE expires_at <= ?', now)
    return expired
  }

  recording(id: Id): Recording | null {
    this.expireRecordings()
    const l = this.um('SELECT * FROM recordings WHERE id = ?', id)
    if (!l) return null
    return {
      id: s(l.id),
      workspaceId: s(l.workspace_id),
      pessoaId: s(l.person_id),
      titulo: s(l.title),
      passos: JSON.parse(s(l.steps)) as RecordedStep[],
      criadoEm: n(l.created_at),
      expiraEm: n(l.expires_at),
    }
  }

  deleteRecording(id: Id) {
    this.exec('DELETE FROM recordings WHERE id = ?', id)
  }

  approveRecording(
    this: Db,
    id: Id,
    d: { nome: string; titulo: string; descricao: string; instrucao: string },
  ) {
    const g = this.recording(id)
    if (!g) return null
    let h: Skill | null = null
    this.sql.transaction(() => {
      h = this.createSkill({ workspaceId: g.workspaceId, ...d })
      this.exec("UPDATE skills SET state = 'proposed' WHERE id = ?", h.id)
      this.exec(
        'INSERT INTO skill_versions (skill_id, version, title, description, instruction, created_at) VALUES (?, 1, ?, ?, ?, ?)',
        h.id,
        d.titulo,
        d.descricao,
        d.instrucao,
        Date.now(),
      )
      this.deleteRecording(id)
    })()
    return h ? this.skill((h as Skill).id) : null
  }

  proposeSkill(
    this: Db,
    d: Pick<Skill, 'workspaceId' | 'nome' | 'titulo' | 'descricao' | 'instrucao'> &
      Partial<Pick<Skill, 'agenteId' | 'origem'>>,
  ) {
    let id = ''
    this.sql.transaction(() => {
      const h = this.createSkill(d)
      id = h.id
      this.exec("UPDATE skills SET state = 'proposed' WHERE id = ?", h.id)
      this.exec(
        'INSERT INTO skill_versions (skill_id, version, title, description, instruction, created_at) VALUES (?, 1, ?, ?, ?, ?)',
        h.id,
        d.titulo,
        d.descricao,
        d.instrucao,
        Date.now(),
      )
    })()
    return this.skill(id) as Skill
  }

  updateSkill(
    this: Db,
    id: Id,
    d: Partial<Pick<Skill, 'nome' | 'titulo' | 'descricao' | 'instrucao' | 'agenteId'>>,
  ) {
    const h = this.skill(id)
    if (!h) return null
    const x = { ...h, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    this.exec(
      `UPDATE skills SET name = ?, title = ?, description = ?, instruction = ?, agent_id = ?, updated_at = ?
       WHERE id = ?`,
      x.nome,
      x.titulo,
      x.descricao,
      x.instrucao,
      x.agenteId,
      Date.now(),
      id,
    )
    return this.skill(id)
  }

  enableSkill(this: Db, id: Id) {
    this.exec("UPDATE skills SET state = 'active', updated_at = ? WHERE id = ?", Date.now(), id)
    return this.skill(id)
  }

  useSkill(id: Id) {
    this.exec('UPDATE skills SET uses = uses + 1 WHERE id = ?', id)
  }

  deleteSkill(id: Id) {
    this.exec('DELETE FROM skills WHERE id = ?', id)
  }

  createPage(
    d: Pick<WikiPage, 'workspaceId' | 'slug' | 'titulo' | 'corpo' | 'autorTipo' | 'autorId'> &
      Partial<Pick<WikiPage, 'tipo' | 'resumo' | 'tags' | 'setorId' | 'estado' | 'sempre'>>,
  ): WikiPage {
    const id = newId()
    const now = Date.now()
    this.exec(
      `INSERT INTO pages (id, workspace_id, slug, title, body, author_type, author_id, editor_type, editor_id,
        created_at, updated_at, type, summary, tags, department_id, state, reviewed_at, always)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.slug,
      d.titulo.trim(),
      d.corpo,
      d.autorTipo,
      d.autorId,
      d.autorTipo,
      d.autorId,
      now,
      now,
      d.tipo ?? 'nota',
      (d.resumo ?? '').trim(),
      JSON.stringify(d.tags ?? []),
      d.setorId ?? null,
      d.estado ?? 'active',
      now,
      d.sempre ? 1 : 0,
    )
    const p = this.page(id) as WikiPage
    this.buildIndex(p)
    return p
  }

  protected buildIndex(p: WikiPage | null, remove = false) {
    if (!p) return
    this.exec('DELETE FROM pages_search WHERE id = ?', p.id)
    if (!remove)
      this.exec(
        'INSERT INTO pages_search (id, workspace_id, title, summary, tags, body) VALUES (?, ?, ?, ?, ?, ?)',
        p.id,
        p.workspaceId,
        p.titulo,
        p.resumo,
        p.tags.join(' '),
        p.corpo,
      )
  }

  brainSearch(
    workspaceId: Id,
    query: string,
    o: { tipo?: string; limite?: number; estados?: WikiPage['estado'][] } = {},
  ): { nota: WikiPage; trecho: string }[] {
    const words = query
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((x) => x.length > 1)
      .slice(0, 12)
    if (!words.length) return []
    const states = o.estados ?? ['active']
    const exec = (merge: string) =>
      this.all(
        `SELECT p.*, snippet(pages_search, 5, '', '', '…', 18) AS trecho
         FROM pages_search b JOIN pages p ON p.id = b.id
         WHERE pages_search MATCH ? AND b.workspace_id = ?
           AND p.state IN (${states.map(() => '?').join(', ')}) ${o.tipo ? 'AND p.type = ?' : ''}
         ORDER BY bm25(pages_search, 0, 0, 6, 3, 3, 1) LIMIT ?`,
        words.map((x) => `"${x}"*`).join(merge),
        workspaceId,
        ...states,
        ...(o.tipo ? [o.tipo] : []),
        o.limite ?? 8,
      )
    let ls = exec(' ')
    if (!ls.length && words.length > 1) ls = exec(' OR ')
    return ls.map((l) => ({ nota: toPage(l), trecho: s(l.trecho).replace(/\s+/g, ' ').trim() }))
  }

  page(id: Id): WikiPage | null {
    const l = this.um('SELECT * FROM pages WHERE id = ?', id)
    return l ? toPage(l) : null
  }

  pageBySlug(workspaceId: Id, slug: string): WikiPage | null {
    const l = this.um('SELECT * FROM pages WHERE workspace_id = ? AND slug = ?', workspaceId, slug)
    return l ? toPage(l) : null
  }

  pages(workspaceId: Id): WikiPage[] {
    return this.all(
      'SELECT * FROM pages WHERE workspace_id = ? ORDER BY pinned DESC, updated_at DESC',
      workspaceId,
    ).map(toPage)
  }

  pageSearch(workspaceId: Id, term: string, limit = 8): WikiPage[] {
    return this.brainSearch(workspaceId, term, { limite: limit }).map((x) => x.nota)
  }

  updatePage(
    id: Id,
    d: Partial<
      Pick<
        WikiPage,
        | 'slug'
        | 'titulo'
        | 'corpo'
        | 'fixada'
        | 'sempre'
        | 'tipo'
        | 'resumo'
        | 'tags'
        | 'setorId'
        | 'estado'
        | 'revisadaEm'
        | 'proposta'
      >
    > &
      Pick<WikiPage, 'editorTipo' | 'editorId'>,
  ): WikiPage | null {
    const p = this.page(id)
    if (!p) return null
    const x = {
      ...p,
      ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)),
    } as WikiPage
    const content = d.corpo !== undefined || d.titulo !== undefined || d.resumo !== undefined
    this.exec(
      `UPDATE pages SET slug = ?, title = ?, body = ?, pinned = ?, editor_type = ?, editor_id = ?,
        updated_at = ?, type = ?, summary = ?, tags = ?, department_id = ?, state = ?, reviewed_at = ?, proposal = ?,
        always = ?
        WHERE id = ?`,
      x.slug,
      x.titulo,
      x.corpo,
      x.fixada ? 1 : 0,
      x.editorTipo,
      x.editorId,
      Date.now(),
      x.tipo,
      x.resumo,
      JSON.stringify(x.tags),
      x.setorId,
      x.estado,
      d.revisadaEm ?? (content ? Date.now() : x.revisadaEm),
      x.proposta ? JSON.stringify(x.proposta) : null,
      x.sempre ? 1 : 0,
      id,
    )
    const fresh = this.page(id)
    this.buildIndex(fresh)
    return fresh
  }

  deletePage(id: Id) {
    this.buildIndex(this.page(id), true)
    this.exec('DELETE FROM pages WHERE id = ?', id)
  }
}
