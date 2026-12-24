import type {
  ConnectionUsage,
  Effect,
  Id,
  InputEventRecord,
  ManagementChange,
  Proposal,
  Provider,
  UsageSummary,
} from '@broto/tipos'
import { BaseBanco } from '../base'
import {
  DIA_MS,
  n,
  novoId,
  ou,
  paraEfeito,
  paraEventoEntrada,
  paraMudanca,
  paraProposta,
  paraUsoDeConexao,
  s,
} from '../linhas'

export class Gestao extends BaseBanco {
  registraMudanca(
    d: Omit<ManagementChange, 'id' | 'desfeitaEm' | 'desfeitaPor' | 'criadoEm'>,
  ): ManagementChange {
    const id = novoId()
    this.roda(
      `INSERT INTO changes (id, workspace_id, target_type, target_id, target_name, action, before_data, after_data, author_type, author_id,
        on_behalf_of, run_id, proposal_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.alvoTipo,
      d.alvoId,
      d.alvoNome,
      d.acao,
      d.antes === null ? null : JSON.stringify(d.antes),
      JSON.stringify(d.depois),
      d.autorTipo,
      d.autorId,
      d.emNomeDe,
      d.execucaoId,
      d.propostaId,
      d.motivo.slice(0, 2000),
      Date.now(),
    )
    return this.mudanca(id) as ManagementChange
  }

  mudanca(id: Id): ManagementChange | null {
    const l = this.um('SELECT * FROM changes WHERE id = ?', id)
    return l ? paraMudanca(l) : null
  }

  mudancas(workspaceId: Id, f: { alvoId?: Id; alvoTipo?: string; limite?: number } = {}): ManagementChange[] {
    const onde = ['workspace_id = ?']
    const vals: unknown[] = [workspaceId]
    if (f.alvoId) {
      onde.push('target_id = ?')
      vals.push(f.alvoId)
    }
    if (f.alvoTipo) {
      onde.push('target_type = ?')
      vals.push(f.alvoTipo)
    }
    vals.push(Math.min(f.limite ?? 100, 500))
    return this.todos(
      `SELECT * FROM changes WHERE ${onde.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
      ...vals,
    ).map(paraMudanca)
  }

  marcaDesfeita(id: Id, pessoaId: Id | null) {
    this.roda(
      'UPDATE changes SET undone_at = ?, undone_by = ? WHERE id = ? AND undone_at IS NULL',
      Date.now(),
      pessoaId,
      id,
    )
  }

  criaProposta(
    d: Pick<
      Proposal,
      'workspaceId' | 'agenteId' | 'execucaoId' | 'conversaId' | 'titulo' | 'porque' | 'itens'
    >,
  ) {
    const id = novoId()
    this.roda(
      `INSERT INTO proposals (id, workspace_id, agent_id, run_id, conversation_id, title, why, items, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.agenteId,
      d.execucaoId,
      d.conversaId,
      d.titulo.slice(0, 200),
      d.porque.slice(0, 4000),
      JSON.stringify(d.itens),
      Date.now(),
    )
    return this.proposta(id) as Proposal
  }

  proposta(id: Id): Proposal | null {
    const l = this.um('SELECT * FROM proposals WHERE id = ?', id)
    return l ? paraProposta(l) : null
  }

  propostas(workspaceId: Id, estado?: Proposal['estado']): Proposal[] {
    return (
      estado
        ? this.todos(
            'SELECT * FROM proposals WHERE workspace_id = ? AND state = ? ORDER BY created_at DESC',
            workspaceId,
            estado,
          )
        : this.todos(
            'SELECT * FROM proposals WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 100',
            workspaceId,
          )
    ).map(paraProposta)
  }

  decideProposta(
    id: Id,
    estado: 'applied' | 'declined' | 'failed',
    pessoaId: Id,
    erro: string | null = null,
  ) {
    return (
      this.roda(
        "UPDATE proposals SET state = ?, decided_by = ?, decided_at = ?, error = ? WHERE id = ? AND state = 'open'",
        estado,
        pessoaId,
        Date.now(),
        erro,
        id,
      ).changes > 0
    )
  }

  anotaUsoDeConexao(d: Omit<ConnectionUsage, 'id' | 'em'> & { workspaceId: Id; em?: number }) {
    const em = d.em ?? Date.now()
    this.roda(
      `INSERT INTO connection_uses (id, workspace_id, connection_id, tool, title, agent_id, run_id,
        conversation_id, level, ok, error, duration_ms, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      novoId(),
      d.workspaceId,
      d.conexaoId,
      d.ferramenta.slice(0, 200),
      d.titulo.slice(0, 300),
      d.agenteId,
      d.execucaoId,
      d.conversaId,
      d.nivel,
      d.ok ? 1 : 0,
      d.erro ? d.erro.slice(0, 500) : null,
      Math.max(0, Math.round(d.duracaoMs)),
      em,
    )
    this.roda('DELETE FROM connection_uses WHERE connection_id = ? AND at < ?', d.conexaoId, em - 90 * DIA_MS)
  }

  usosDaConexao(conexaoId: Id, limite = 50): ConnectionUsage[] {
    return this.todos(
      'SELECT * FROM connection_uses WHERE connection_id = ? ORDER BY at DESC LIMIT ?',
      conexaoId,
      Math.min(Math.max(1, limite), 200),
    ).map(paraUsoDeConexao)
  }

  resumoDeUsos(workspaceId: Id, desde: number): Record<Id, UsageSummary> {
    const saida: Record<Id, UsageSummary> = {}
    for (const l of this.todos(
      `SELECT connection_id, MAX(at) AS ultimo, SUM(CASE WHEN at >= ? THEN 1 ELSE 0 END) AS uses,
        SUM(CASE WHEN at >= ? AND ok = 0 THEN 1 ELSE 0 END) AS falhas
        FROM connection_uses WHERE workspace_id = ? GROUP BY connection_id`,
      desde,
      desde,
      workspaceId,
    ))
      saida[s(l.connection_id)] = { ultimo: n(l.ultimo), usos: n(l.uses ?? 0), falhas: n(l.falhas ?? 0) }
    return saida
  }

  comecaEfeito(d: {
    workspaceId: Id
    execucaoId: Id
    chamadaId: string
    ferramenta: string
    argumentos: unknown
  }) {
    const agora = Date.now()
    this.roda(
      `INSERT OR IGNORE INTO effects (id, workspace_id, run_id, call_id, tool, arguments, state,
        created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'doing', ?, ?)`,
      novoId(),
      d.workspaceId,
      d.execucaoId,
      d.chamadaId,
      d.ferramenta,
      JSON.stringify(d.argumentos ?? {}).slice(0, 20_000),
      agora,
      agora,
    )
    return this.efeito(d.execucaoId, d.chamadaId) as Effect
  }

  efeito(execucaoId: Id, chamadaId: string): Effect | null {
    const l = this.um('SELECT * FROM effects WHERE run_id = ? AND call_id = ?', execucaoId, chamadaId)
    return l ? paraEfeito(l) : null
  }

  efeitosDaExecucao(execucaoId: Id): Effect[] {
    return this.todos('SELECT * FROM effects WHERE run_id = ? ORDER BY created_at', execucaoId).map(
      paraEfeito,
    )
  }

  fechaEfeito(id: Id, estado: 'done' | 'failed', resultado: string) {
    this.roda(
      'UPDATE effects SET state = ?, result = ?, updated_at = ? WHERE id = ?',
      estado,
      resultado.slice(0, 20_000),
      Date.now(),
      id,
    )
  }

  eventosDaExecucao(execucaoId: Id): InputEventRecord[] {
    return this.todos('SELECT * FROM inbound_events WHERE run_id = ? ORDER BY created_at', execucaoId).map(
      paraEventoEntrada,
    )
  }

  agentesComMemoria(minimo: number): Id[] {
    return this.todos(
      `SELECT m.agent_id FROM memories m JOIN agents a ON a.id = m.agent_id
       WHERE m.state = 'active' AND a.archived = 0 GROUP BY m.agent_id HAVING count(*) >= ?`,
      minimo,
    ).map((l) => s(l.agent_id))
  }

  memoriaCuradaEm(agenteId: Id): number | null {
    const l = this.um('SELECT memory_curated_at FROM agents WHERE id = ?', agenteId)
    return l?.memory_curated_at == null ? null : n(l.memory_curated_at)
  }

  marcaMemoriaCurada(agenteId: Id, t = Date.now()) {
    this.roda('UPDATE agents SET memory_curated_at = ? WHERE id = ?', t, agenteId)
  }

  descartaEvento(id: Id) {
    this.roda("UPDATE inbound_events SET state = 'discarded' WHERE id = ? AND state = 'pending'", id)
  }

  eventosProntos(t = Date.now(), limite = 500): InputEventRecord[] {
    return this.todos(
      "SELECT * FROM inbound_events WHERE state = 'pending' AND ready_at <= ? ORDER BY created_at LIMIT ?",
      t,
      limite,
    ).map(paraEventoEntrada)
  }

  temEventosPendentes() {
    return Boolean(this.um("SELECT 1 FROM inbound_events WHERE state = 'pending' LIMIT 1"))
  }

  ligaEventos(ids: Id[], execucaoId: Id): number {
    if (!ids.length) return 0
    return this.roda(
      `UPDATE inbound_events SET state = 'processing', run_id = ? WHERE state = 'pending' AND id IN (${ids.map(() => '?').join(',')})`,
      execucaoId,
      ...ids,
    ).changes
  }

  fechaEventos(execucaoId: Id, estado: 'done' | 'failed') {
    this.roda(
      "UPDATE inbound_events SET state = ? WHERE run_id = ? AND state = 'processing'",
      estado,
      execucaoId,
    )
  }

  eventosEntrada(workspaceId: Id, opcoes: { agenteId?: Id; limite?: number } = {}): InputEventRecord[] {
    return this.todos(
      `SELECT * FROM inbound_events WHERE workspace_id = ? ${opcoes.agenteId ? 'AND agent_id = ?' : ''}
       ORDER BY created_at DESC LIMIT ?`,
      workspaceId,
      ...(opcoes.agenteId ? [opcoes.agenteId] : []),
      opcoes.limite ?? 100,
    ).map(paraEventoEntrada)
  }

  avancaRotina(
    id: Id,
    esperado: number | null,
    d: { proximaEm: number | null; ativa?: boolean; ultimaEm: number },
  ) {
    return (
      this.roda(
        `UPDATE routines SET next_at = ?, active = coalesce(?, active), last_at = ?, last_state = 'queued'
         WHERE id = ? AND next_at IS ?`,
        d.proximaEm,
        d.ativa === undefined ? null : Number(d.ativa),
        d.ultimaEm,
        id,
        esperado,
      ).changes > 0
    )
  }

  uso(workspaceId: Id, desde: number) {
    return this.todos(
      `SELECT agent_id, count(*) AS runs, sum(input_tokens) AS entrada, sum(output_tokens) AS saida
       FROM runs WHERE workspace_id = ? AND created_at >= ? GROUP BY agent_id`,
      workspaceId,
      desde,
    ).map((l) => ({
      agenteId: s(l.agent_id),
      execucoes: n(l.runs),
      entrada: n(l.entrada),
      saida: n(l.saida),
    }))
  }

  usoAgregado(workspaceId: Id, desde: number) {
    return this.todos(
      `SELECT provider, model, agent_id, account_id, count(*) AS runs,
        sum(input_tokens) AS entrada, sum(output_tokens) AS saida
       FROM runs WHERE workspace_id = ? AND created_at >= ?
       GROUP BY provider, model, agent_id, account_id ORDER BY runs DESC`,
      workspaceId,
      desde,
    ).map((l) => ({
      provedor: ou(l.provider) as Provider | null,
      modelo: ou(l.model) as string | null,
      agenteId: s(l.agent_id),
      contaId: ou(l.account_id) as Id | null,
      execucoes: n(l.runs),
      entrada: n(l.entrada),
      saida: n(l.saida),
    }))
  }

  usoDiario(workspaceId: Id, desde: number) {
    return this.todos(
      `SELECT date(created_at / 1000, 'unixepoch', 'localtime') AS dia, agent_id, count(*) AS runs,
        sum(input_tokens) AS entrada, sum(output_tokens) AS saida
       FROM runs WHERE workspace_id = ? AND created_at >= ? GROUP BY dia, agent_id ORDER BY dia`,
      workspaceId,
      desde,
    ).map((l) => ({
      dia: s(l.dia),
      agenteId: s(l.agent_id),
      execucoes: n(l.runs),
      entrada: n(l.entrada),
      saida: n(l.saida),
    }))
  }
}
