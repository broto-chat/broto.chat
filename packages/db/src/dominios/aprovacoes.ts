import type {
  Aprovacao,
  ComentarioTarefa,
  Id,
  LugarDecisao,
  MetodoDecisao,
  Rotina,
  Tarefa,
} from '@broto/tipos'
import { BaseBanco } from '../base'
import type { Banco } from '../index'
import { hashDoGatilho, n, novoId, paraAprovacao, paraRotina, paraTarefa } from '../linhas'

export class Aprovacoes extends BaseBanco {
  criaAprovacao(
    d: Omit<Aprovacao, 'id' | 'estado' | 'decididaPor' | 'decididaEm' | 'criadoEm'> & { chamadaId: string },
  ) {
    const id = novoId()
    this.roda(
      `INSERT INTO approvals (id, workspace_id, run_id, agent_id, conversation_id, tool, arguments, call_id,
        title, summary, risk, reason, releasable, irreversible, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.execucaoId,
      d.agenteId,
      d.conversaId,
      d.ferramenta,
      JSON.stringify(d.argumentos),
      d.chamadaId,
      d.titulo,
      d.resumo,
      d.risco,
      d.motivo,
      Number(d.liberavel),
      Number(d.irreversivel ?? false),
      Date.now(),
    )
    return this.aprovacao(id) as Aprovacao & { chamadaId: string }
  }

  aprovacao(id: Id) {
    const l = this.um('SELECT * FROM approvals WHERE id = ?', id)
    return l ? paraAprovacao(l) : null
  }

  aprovacaoDaChamada(execucaoId: Id, chamadaId: string) {
    const l = this.um(
      'SELECT * FROM approvals WHERE run_id = ? AND call_id = ? ORDER BY created_at DESC LIMIT 1',
      execucaoId,
      chamadaId,
    )
    return l ? paraAprovacao(l) : null
  }

  respondeAprovacao(id: Id, resposta: string) {
    this.roda("UPDATE approvals SET response = ? WHERE id = ? AND state = 'pendente'", resposta, id)
    return this.aprovacao(id)
  }

  aprovacoes(workspaceId: Id, estado?: Aprovacao['estado']) {
    return (
      estado
        ? this.todos(
            'SELECT * FROM approvals WHERE workspace_id = ? AND state = ? ORDER BY created_at DESC',
            workspaceId,
            estado,
          )
        : this.todos(
            'SELECT * FROM approvals WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 100',
            workspaceId,
          )
    ).map(paraAprovacao)
  }

  aprovacoesPendentes() {
    return this.todos("SELECT * FROM approvals WHERE state = 'pendente' ORDER BY created_at LIMIT 500").map(
      paraAprovacao,
    )
  }

  aprovacoesDaExecucao(execucaoId: Id) {
    return this.todos('SELECT * FROM approvals WHERE run_id = ? ORDER BY created_at', execucaoId).map(
      paraAprovacao,
    )
  }

  decide(
    id: Id,
    estado: 'aprovada' | 'recusada',
    pessoaId: Id,
    onde?: LugarDecisao,
    como?: { metodo?: MetodoDecisao; segurouMs?: number },
  ) {
    const r = this.roda(
      `UPDATE approvals SET state = ?, decided_by = ?, decided_at = ?, decided_where = ?, decided_method = ?, held_ms = ? WHERE id = ? AND state = 'pendente'`,
      estado,
      pessoaId,
      Date.now(),
      onde ?? null,
      como?.metodo ?? null,
      como?.segurouMs ?? null,
      id,
    )
    return r.changes > 0 ? this.aprovacao(id) : null
  }

  retomaExecucao(this: Banco, id: Id) {
    const r = this.roda(
      `UPDATE runs SET state = 'na_fila', updated_at = ? WHERE id = ? AND state = 'esperando'`,
      Date.now(),
      id,
    )
    return r.changes > 0 ? this.execucao(id) : null
  }

  expiraAprovacao(id: Id, t = Date.now()) {
    const r = this.roda(
      `UPDATE approvals SET state = 'expirada', decided_by = NULL, decided_at = ? WHERE id = ? AND state = 'pendente'`,
      t,
      id,
    )
    return r.changes > 0 ? this.aprovacao(id) : null
  }

  criaTarefa(
    d: Pick<Tarefa, 'workspaceId' | 'titulo'> &
      Partial<
        Pick<
          Tarefa,
          'descricao' | 'agenteId' | 'criadaPor' | 'conversaId' | 'estado' | 'prazo' | 'prioridade'
        >
      >,
  ): Tarefa {
    const id = novoId()
    const agora = Date.now()
    const numero = n(
      this.um('SELECT coalesce(max(number), 0) + 1 AS n FROM tasks WHERE workspace_id = ?', d.workspaceId)?.n,
    )
    this.roda(
      `INSERT INTO tasks (id, workspace_id, number, title, description, state, agent_id, created_by, conversation_id,
        created_at, updated_at, due, priority) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      numero,
      d.titulo.trim(),
      d.descricao ?? '',
      d.estado ?? 'a_fazer',
      d.agenteId ?? null,
      d.criadaPor ?? null,
      d.conversaId ?? null,
      agora,
      agora,
      d.prazo ?? null,
      d.prioridade ?? 'normal',
    )
    return this.tarefa(id) as Tarefa
  }

  tarefa(id: Id): Tarefa | null {
    const l = this.um('SELECT * FROM tasks WHERE id = ?', id)
    return l ? paraTarefa(l) : null
  }

  tarefas(workspaceId: Id): Tarefa[] {
    return this.todos('SELECT * FROM tasks WHERE workspace_id = ? ORDER BY number DESC', workspaceId).map(
      paraTarefa,
    )
  }

  atualizaTarefa(
    id: Id,
    d: Partial<
      Pick<
        Tarefa,
        | 'titulo'
        | 'descricao'
        | 'estado'
        | 'agenteId'
        | 'prazo'
        | 'prioridade'
        | 'arquivada'
        | 'comentarios'
        | 'plano'
        | 'progresso'
        | 'provas'
        | 'continuar'
        | 'voltas'
      >
    >,
  ) {
    const t = this.tarefa(id)
    if (!t) return null
    this.roda(
      `UPDATE tasks SET title = ?, description = ?, state = ?, agent_id = ?, due = ?, priority = ?,
        archived = ?, comments = ?, plan = ?, progress = ?, proofs = ?, keep_going = ?, rounds = ?, updated_at = ?
        WHERE id = ?`,
      d.titulo ?? t.titulo,
      d.descricao ?? t.descricao,
      d.estado ?? t.estado,
      d.agenteId === undefined ? t.agenteId : d.agenteId,
      d.prazo === undefined ? t.prazo : d.prazo,
      d.prioridade ?? t.prioridade,
      Number(d.arquivada ?? t.arquivada),
      JSON.stringify(d.comentarios ?? t.comentarios),
      JSON.stringify(d.plano ?? t.plano),
      JSON.stringify((d.progresso ?? t.progresso).slice(-200)),
      JSON.stringify((d.provas ?? t.provas).slice(-40)),
      Number(d.continuar ?? t.continuar),
      d.voltas ?? t.voltas,
      Date.now(),
      id,
    )
    return this.tarefa(id)
  }

  comentaTarefa(id: Id, c: Omit<ComentarioTarefa, 'id' | 'em'>) {
    const t = this.tarefa(id)
    if (!t) return null
    const novo: ComentarioTarefa = { ...c, id: novoId(), em: Date.now() }
    return this.atualizaTarefa(id, { comentarios: [...t.comentarios, novo] })
  }

  apagaTarefa(id: Id) {
    this.roda('DELETE FROM tasks WHERE id = ?', id)
  }

  criaRotina(
    d: Pick<Rotina, 'workspaceId' | 'agenteId' | 'nome' | 'quando' | 'instrucao'> &
      Partial<Pick<Rotina, 'conversaId' | 'proximaEm' | 'gatilho' | 'token'>>,
  ): Rotina {
    const id = novoId()
    this.roda(
      `INSERT INTO routines (id, workspace_id, agent_id, name, schedule, instruction, conversation_id, active, next_at, created_at, trigger_type, token_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.agenteId,
      d.nome.trim(),
      d.quando.trim(),
      d.instrucao,
      d.conversaId ?? null,
      d.proximaEm ?? null,
      Date.now(),
      d.gatilho ?? 'agenda',
      d.token ? hashDoGatilho(d.token) : null,
    )
    return { ...(this.rotina(id) as Rotina), token: d.token ?? null }
  }

  trocaTokenDaRotina(id: Id, token: string): Rotina | null {
    const r = this.um("SELECT id FROM routines WHERE id = ? AND trigger_type = 'webhook'", id)
    if (!r) return null
    this.roda('UPDATE routines SET token_hash = ?, token = NULL WHERE id = ?', hashDoGatilho(token), id)
    return { ...(this.rotina(id) as Rotina), token }
  }

  rotinaPorToken(token: string): Rotina | null {
    const l = this.um(
      "SELECT * FROM routines WHERE token_hash = ? AND trigger_type = 'webhook'",
      hashDoGatilho(token),
    )
    return l ? paraRotina(l) : null
  }

  rotina(id: Id): Rotina | null {
    const l = this.um('SELECT * FROM routines WHERE id = ?', id)
    return l ? paraRotina(l) : null
  }

  rotinas(workspaceId: Id): Rotina[] {
    return this.todos('SELECT * FROM routines WHERE workspace_id = ? ORDER BY next_at', workspaceId).map(
      paraRotina,
    )
  }

  rotinasGithubAtivas(): Rotina[] {
    return this.todos("SELECT * FROM routines WHERE trigger_type = 'github' AND active = 1").map(paraRotina)
  }

  rotinasVencidas(agora: number): Rotina[] {
    return this.todos(
      'SELECT * FROM routines WHERE active = 1 AND next_at IS NOT NULL AND next_at <= ?',
      agora,
    ).map(paraRotina)
  }

  atualizaRotina(
    id: Id,
    d: Partial<
      Pick<
        Rotina,
        'nome' | 'quando' | 'instrucao' | 'ativa' | 'proximaEm' | 'ultimaEm' | 'ultimoEstado' | 'conversaId'
      >
    >,
  ) {
    const r = this.rotina(id)
    if (!r) return null
    const x = { ...r, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    this.roda(
      `UPDATE routines SET name = ?, schedule = ?, instruction = ?, active = ?, next_at = ?, last_at = ?, last_state = ?, conversation_id = ?
       WHERE id = ?`,
      x.nome,
      x.quando,
      x.instrucao,
      Number(x.ativa),
      x.proximaEm,
      x.ultimaEm,
      x.ultimoEstado,
      x.conversaId,
      id,
    )
    return this.rotina(id)
  }

  apagaRotina(id: Id) {
    this.roda('DELETE FROM routines WHERE id = ?', id)
  }
}
