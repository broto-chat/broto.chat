import type { Habilidade, Id, Memoria } from '@broto/tipos'
import { BaseBanco } from '../base'
import { novoId, paraHabilidade, paraMemoria } from '../linhas'

export class Habilidades extends BaseBanco {
  criaMemoria(
    d: Pick<Memoria, 'workspaceId' | 'agenteId' | 'texto' | 'origem'> & Partial<Pick<Memoria, 'estado'>>,
  ) {
    const id = novoId()
    this.roda(
      'INSERT INTO memories (id, workspace_id, agent_id, text, source, state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      d.workspaceId,
      d.agenteId,
      d.texto.trim(),
      d.origem,
      d.estado ?? 'active',
      Date.now(),
    )
    return this.memoria(id) as Memoria
  }

  importados(workspaceId: Id, pessoaId: Id, app: string, ref: string) {
    const m = new Map<string, { alvoId: Id; impressao: string; adotado: boolean }>()
    for (const l of this.todos(
      'SELECT type, key, target_id, fingerprint, adopted FROM imports WHERE workspace_id = ? AND person_id = ? AND source_app = ? AND source_ref = ?',
      workspaceId,
      pessoaId,
      app,
      ref,
    ) as { type: string; key: string; target_id: string; fingerprint: string; adopted: number }[])
      m.set(`${l.type}:${l.key}`, { alvoId: l.target_id, impressao: l.fingerprint, adotado: l.adopted === 1 })
    return m
  }

  marcaImportado(d: {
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
    this.roda(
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

  pacotesImportados(workspaceId: Id) {
    return this.todos(
      `SELECT source_app AS app, source_ref AS ref, type, COUNT(*) AS n, MAX(created_at) AS at
       FROM imports WHERE workspace_id = ? AND adopted = 0 GROUP BY source_app, source_ref, type`,
      workspaceId,
    ) as { app: string; ref: string; tipo: string; n: number; em: number }[]
  }

  memoria(id: Id): Memoria | null {
    const l = this.um('SELECT * FROM memories WHERE id = ?', id)
    return l ? paraMemoria(l) : null
  }

  memorias(agenteId: Id, estado?: Memoria['estado']): Memoria[] {
    return this.todos(
      `SELECT * FROM memories WHERE agent_id = ? ${estado ? 'AND state = ?' : ''} ORDER BY created_at`,
      ...(estado ? [agenteId, estado] : [agenteId]),
    ).map(paraMemoria)
  }

  memoriasSugeridas(workspaceId: Id): Memoria[] {
    return this.todos(
      "SELECT * FROM memories WHERE workspace_id = ? AND state = 'suggested' ORDER BY created_at",
      workspaceId,
    ).map(paraMemoria)
  }

  atualizaMemoria(id: Id, d: Partial<Pick<Memoria, 'texto' | 'estado'>>) {
    const m = this.memoria(id)
    if (!m) return null
    this.roda(
      'UPDATE memories SET text = ?, state = ? WHERE id = ?',
      d.texto ?? m.texto,
      d.estado ?? m.estado,
      id,
    )
    return this.memoria(id)
  }

  apagaMemoria(id: Id) {
    this.roda('DELETE FROM memories WHERE id = ?', id)
  }

  criaHabilidade(
    d: Pick<Habilidade, 'workspaceId' | 'nome' | 'titulo' | 'instrucao'> &
      Partial<Pick<Habilidade, 'agenteId' | 'descricao'>>,
  ) {
    const id = novoId()
    const agora = Date.now()
    this.roda(
      `INSERT INTO skills (id, workspace_id, agent_id, name, title, description, instruction, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.agenteId ?? null,
      d.nome,
      d.titulo.trim(),
      d.descricao ?? '',
      d.instrucao,
      agora,
      agora,
    )
    return this.habilidade(id) as Habilidade
  }

  habilidade(id: Id): Habilidade | null {
    const l = this.um('SELECT * FROM skills WHERE id = ?', id)
    return l ? paraHabilidade(l) : null
  }

  habilidadePorNome(workspaceId: Id, nome: string, incluiPropostas = false): Habilidade | null {
    const l = this.um('SELECT * FROM skills WHERE workspace_id = ? AND name = ?', workspaceId, nome)
    const h = l ? paraHabilidade(l) : null
    return h && (incluiPropostas || h.estado !== 'proposed') ? h : null
  }

  habilidades(workspaceId: Id, incluiPropostas = false): Habilidade[] {
    return this.todos('SELECT * FROM skills WHERE workspace_id = ? ORDER BY uses DESC, title', workspaceId)
      .map(paraHabilidade)
      .filter((h) => incluiPropostas || h.estado !== 'proposed')
  }
}
