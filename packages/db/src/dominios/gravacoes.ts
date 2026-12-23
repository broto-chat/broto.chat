import {
  EXPIRA_GRAVACAO_MS,
  type Gravacao,
  type Habilidade,
  type Id,
  type PaginaWiki,
  type PassoGravado,
} from '@broto/tipos'
import { BaseBanco } from '../base'
import type { Banco } from '../index'
import { n, novoId, paraPagina, s } from '../linhas'

export class Gravacoes extends BaseBanco {
  criaGravacao(d: { workspaceId: Id; pessoaId: Id; titulo: string; passos: PassoGravado[] }): Gravacao {
    const id = novoId()
    const agora = Date.now()
    this.roda(
      'INSERT INTO recordings (id, workspace_id, person_id, title, steps, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      d.workspaceId,
      d.pessoaId,
      d.titulo,
      JSON.stringify(d.passos),
      agora,
      agora + EXPIRA_GRAVACAO_MS,
    )
    return this.gravacao(id) as Gravacao
  }

  expiraGravacoes(agora = Date.now()): { id: Id; workspaceId: Id }[] {
    const venceu = this.todos('SELECT id, workspace_id FROM recordings WHERE expires_at <= ?', agora).map(
      (l) => ({
        id: s(l.id),
        workspaceId: s(l.workspace_id),
      }),
    )
    if (venceu.length) this.roda('DELETE FROM recordings WHERE expires_at <= ?', agora)
    return venceu
  }

  gravacao(id: Id): Gravacao | null {
    this.expiraGravacoes()
    const l = this.um('SELECT * FROM recordings WHERE id = ?', id)
    if (!l) return null
    return {
      id: s(l.id),
      workspaceId: s(l.workspace_id),
      pessoaId: s(l.person_id),
      titulo: s(l.title),
      passos: JSON.parse(s(l.steps)) as PassoGravado[],
      criadoEm: n(l.created_at),
      expiraEm: n(l.expires_at),
    }
  }

  apagaGravacao(id: Id) {
    this.roda('DELETE FROM recordings WHERE id = ?', id)
  }

  aprovaGravacao(
    this: Banco,
    id: Id,
    d: { nome: string; titulo: string; descricao: string; instrucao: string },
  ) {
    const g = this.gravacao(id)
    if (!g) return null
    let h: Habilidade | null = null
    this.sql.transaction(() => {
      h = this.criaHabilidade({ workspaceId: g.workspaceId, ...d })
      this.roda("UPDATE skills SET state = 'proposed' WHERE id = ?", h.id)
      this.roda(
        'INSERT INTO skill_versions (skill_id, version, title, description, instruction, created_at) VALUES (?, 1, ?, ?, ?, ?)',
        h.id,
        d.titulo,
        d.descricao,
        d.instrucao,
        Date.now(),
      )
      this.apagaGravacao(id)
    })()
    return h ? this.habilidade((h as Habilidade).id) : null
  }

  propoeHabilidade(
    this: Banco,
    d: {
      workspaceId: Id
      nome: string
      titulo: string
      descricao: string
      instrucao: string
    },
  ) {
    let id = ''
    this.sql.transaction(() => {
      const h = this.criaHabilidade(d)
      id = h.id
      this.roda("UPDATE skills SET state = 'proposed' WHERE id = ?", h.id)
      this.roda(
        'INSERT INTO skill_versions (skill_id, version, title, description, instruction, created_at) VALUES (?, 1, ?, ?, ?, ?)',
        h.id,
        d.titulo,
        d.descricao,
        d.instrucao,
        Date.now(),
      )
    })()
    return this.habilidade(id) as Habilidade
  }

  atualizaHabilidade(
    this: Banco,
    id: Id,
    d: Partial<Pick<Habilidade, 'nome' | 'titulo' | 'descricao' | 'instrucao' | 'agenteId'>>,
  ) {
    const h = this.habilidade(id)
    if (!h) return null
    const x = { ...h, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    this.roda(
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
    return this.habilidade(id)
  }

  ativaHabilidade(this: Banco, id: Id) {
    this.roda("UPDATE skills SET state = 'active', updated_at = ? WHERE id = ?", Date.now(), id)
    return this.habilidade(id)
  }

  usaHabilidade(id: Id) {
    this.roda('UPDATE skills SET uses = uses + 1 WHERE id = ?', id)
  }

  apagaHabilidade(id: Id) {
    this.roda('DELETE FROM skills WHERE id = ?', id)
  }

  criaPagina(
    d: Pick<PaginaWiki, 'workspaceId' | 'slug' | 'titulo' | 'corpo' | 'autorTipo' | 'autorId'> &
      Partial<Pick<PaginaWiki, 'tipo' | 'resumo' | 'tags' | 'setorId' | 'estado' | 'sempre'>>,
  ): PaginaWiki {
    const id = novoId()
    const agora = Date.now()
    this.roda(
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
      agora,
      agora,
      d.tipo ?? 'nota',
      (d.resumo ?? '').trim(),
      JSON.stringify(d.tags ?? []),
      d.setorId ?? null,
      d.estado ?? 'active',
      agora,
      d.sempre ? 1 : 0,
    )
    const p = this.pagina(id) as PaginaWiki
    this.indexa(p)
    return p
  }

  protected indexa(p: PaginaWiki | null, apaga = false) {
    if (!p) return
    this.roda('DELETE FROM pages_search WHERE id = ?', p.id)
    if (!apaga)
      this.roda(
        'INSERT INTO pages_search (id, workspace_id, title, summary, tags, body) VALUES (?, ?, ?, ?, ?, ?)',
        p.id,
        p.workspaceId,
        p.titulo,
        p.resumo,
        p.tags.join(' '),
        p.corpo,
      )
  }

  buscaCerebro(
    workspaceId: Id,
    consulta: string,
    o: { tipo?: string; limite?: number; estados?: PaginaWiki['estado'][] } = {},
  ): { nota: PaginaWiki; trecho: string }[] {
    const palavras = consulta
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((x) => x.length > 1)
      .slice(0, 12)
    if (!palavras.length) return []
    const estados = o.estados ?? ['active']
    const roda = (junta: string) =>
      this.todos(
        `SELECT p.*, snippet(pages_search, 5, '', '', '…', 18) AS trecho
         FROM pages_search b JOIN pages p ON p.id = b.id
         WHERE pages_search MATCH ? AND b.workspace_id = ?
           AND p.state IN (${estados.map(() => '?').join(', ')}) ${o.tipo ? 'AND p.type = ?' : ''}
         ORDER BY bm25(pages_search, 0, 0, 6, 3, 3, 1) LIMIT ?`,
        palavras.map((x) => `"${x}"*`).join(junta),
        workspaceId,
        ...estados,
        ...(o.tipo ? [o.tipo] : []),
        o.limite ?? 8,
      )
    let ls = roda(' ')
    if (!ls.length && palavras.length > 1) ls = roda(' OR ')
    return ls.map((l) => ({ nota: paraPagina(l), trecho: s(l.trecho).replace(/\s+/g, ' ').trim() }))
  }

  pagina(id: Id): PaginaWiki | null {
    const l = this.um('SELECT * FROM pages WHERE id = ?', id)
    return l ? paraPagina(l) : null
  }

  paginaPorSlug(workspaceId: Id, slug: string): PaginaWiki | null {
    const l = this.um('SELECT * FROM pages WHERE workspace_id = ? AND slug = ?', workspaceId, slug)
    return l ? paraPagina(l) : null
  }

  paginas(workspaceId: Id): PaginaWiki[] {
    return this.todos(
      'SELECT * FROM pages WHERE workspace_id = ? ORDER BY pinned DESC, updated_at DESC',
      workspaceId,
    ).map(paraPagina)
  }

  buscaPaginas(workspaceId: Id, termo: string, limite = 8): PaginaWiki[] {
    return this.buscaCerebro(workspaceId, termo, { limite }).map((x) => x.nota)
  }

  atualizaPagina(
    id: Id,
    d: Partial<
      Pick<
        PaginaWiki,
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
      Pick<PaginaWiki, 'editorTipo' | 'editorId'>,
  ): PaginaWiki | null {
    const p = this.pagina(id)
    if (!p) return null
    const x = {
      ...p,
      ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)),
    } as PaginaWiki
    const conteudo = d.corpo !== undefined || d.titulo !== undefined || d.resumo !== undefined
    this.roda(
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
      d.revisadaEm ?? (conteudo ? Date.now() : x.revisadaEm),
      x.proposta ? JSON.stringify(x.proposta) : null,
      x.sempre ? 1 : 0,
      id,
    )
    const nova = this.pagina(id)
    this.indexa(nova)
    return nova
  }

  apagaPagina(id: Id) {
    this.indexa(this.pagina(id), true)
    this.roda('DELETE FROM pages WHERE id = ?', id)
  }
}
