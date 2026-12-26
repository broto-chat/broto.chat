import {
  type ConnectionUsage,
  type Effect,
  englishTool,
  type Id,
  type InputEventRecord,
  type ManagementChange,
  type Proposal,
  type Provider,
  type UsageSummary,
} from '@broto/types'
import { BaseDatabase } from '../base'
import {
  DAY_MS,
  n,
  newId,
  or,
  s,
  toChange,
  toConnectionUsage,
  toEffect,
  toInputEvent,
  toProposal,
} from '../lines'

export class Management extends BaseDatabase {
  registerChange(
    d: Omit<ManagementChange, 'id' | 'desfeitaEm' | 'desfeitaPor' | 'criadoEm'>,
  ): ManagementChange {
    const id = newId()
    this.exec(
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
    return this.change(id) as ManagementChange
  }

  change(id: Id): ManagementChange | null {
    const l = this.um('SELECT * FROM changes WHERE id = ?', id)
    return l ? toChange(l) : null
  }

  changes(workspaceId: Id, f: { alvoId?: Id; alvoTipo?: string; limite?: number } = {}): ManagementChange[] {
    const where = ['workspace_id = ?']
    const values: unknown[] = [workspaceId]
    if (f.alvoId) {
      where.push('target_id = ?')
      values.push(f.alvoId)
    }
    if (f.alvoTipo) {
      where.push('target_type = ?')
      values.push(f.alvoTipo)
    }
    values.push(Math.min(f.limite ?? 100, 500))
    return this.all(
      `SELECT * FROM changes WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
      ...values,
    ).map(toChange)
  }

  undoneMark(id: Id, personId: Id | null) {
    this.exec(
      'UPDATE changes SET undone_at = ?, undone_by = ? WHERE id = ? AND undone_at IS NULL',
      Date.now(),
      personId,
      id,
    )
  }

  createProposal(
    d: Pick<
      Proposal,
      'workspaceId' | 'agenteId' | 'execucaoId' | 'conversaId' | 'titulo' | 'porque' | 'itens'
    >,
  ) {
    const id = newId()
    this.exec(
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
    return this.proposal(id) as Proposal
  }

  proposal(id: Id): Proposal | null {
    const l = this.um('SELECT * FROM proposals WHERE id = ?', id)
    return l ? toProposal(l) : null
  }

  proposals(workspaceId: Id, state?: Proposal['estado']): Proposal[] {
    return (
      state
        ? this.all(
            'SELECT * FROM proposals WHERE workspace_id = ? AND state = ? ORDER BY created_at DESC',
            workspaceId,
            state,
          )
        : this.all(
            'SELECT * FROM proposals WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 100',
            workspaceId,
          )
    ).map(toProposal)
  }

  decideProposal(
    id: Id,
    state: 'applied' | 'declined' | 'failed',
    personId: Id,
    error: string | null = null,
  ) {
    return (
      this.exec(
        "UPDATE proposals SET state = ?, decided_by = ?, decided_at = ?, error = ? WHERE id = ? AND state = 'open'",
        state,
        personId,
        Date.now(),
        error,
        id,
      ).changes > 0
    )
  }

  noteConnectionUsage(d: Omit<ConnectionUsage, 'id' | 'em'> & { workspaceId: Id; em?: number }) {
    const inIn = d.em ?? Date.now()
    this.exec(
      `INSERT INTO connection_uses (id, workspace_id, connection_id, tool, title, agent_id, run_id,
        conversation_id, level, ok, error, duration_ms, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId(),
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
      inIn,
    )
    this.exec(
      'DELETE FROM connection_uses WHERE connection_id = ? AND at < ?',
      d.conexaoId,
      inIn - 90 * DAY_MS,
    )
  }

  connectionUsages(connectionId: Id, limit = 50): ConnectionUsage[] {
    return this.all(
      'SELECT * FROM connection_uses WHERE connection_id = ? ORDER BY at DESC LIMIT ?',
      connectionId,
      Math.min(Math.max(1, limit), 200),
    ).map(toConnectionUsage)
  }

  usageSummary(workspaceId: Id, since: number): Record<Id, UsageSummary> {
    const output: Record<Id, UsageSummary> = {}
    for (const l of this.all(
      `SELECT connection_id, MAX(at) AS ultimo, SUM(CASE WHEN at >= ? THEN 1 ELSE 0 END) AS uses,
        SUM(CASE WHEN at >= ? AND ok = 0 THEN 1 ELSE 0 END) AS falhas
        FROM connection_uses WHERE workspace_id = ? GROUP BY connection_id`,
      since,
      since,
      workspaceId,
    ))
      output[s(l.connection_id)] = { ultimo: n(l.ultimo), usos: n(l.uses ?? 0), falhas: n(l.falhas ?? 0) }
    return output
  }

  startEffect(d: {
    workspaceId: Id
    execucaoId: Id
    chamadaId: string
    ferramenta: string
    argumentos: unknown
  }) {
    const now = Date.now()
    this.exec(
      `INSERT OR IGNORE INTO effects (id, workspace_id, run_id, call_id, tool, arguments, state,
        created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'doing', ?, ?)`,
      newId(),
      d.workspaceId,
      d.execucaoId,
      d.chamadaId,
      englishTool(d.ferramenta),
      JSON.stringify(d.argumentos ?? {}).slice(0, 20_000),
      now,
      now,
    )
    return this.effect(d.execucaoId, d.chamadaId) as Effect
  }

  effect(runId: Id, callId: string): Effect | null {
    const l = this.um('SELECT * FROM effects WHERE run_id = ? AND call_id = ?', runId, callId)
    return l ? toEffect(l) : null
  }

  runEffects(runId: Id): Effect[] {
    return this.all('SELECT * FROM effects WHERE run_id = ? ORDER BY created_at', runId).map(toEffect)
  }

  closeEffect(id: Id, state: 'done' | 'failed', result: string) {
    this.exec(
      'UPDATE effects SET state = ?, result = ?, updated_at = ? WHERE id = ?',
      state,
      result.slice(0, 20_000),
      Date.now(),
      id,
    )
  }

  runEvents(runId: Id): InputEventRecord[] {
    return this.all('SELECT * FROM inbound_events WHERE run_id = ? ORDER BY created_at', runId).map(
      toInputEvent,
    )
  }

  agentsWithMemory(minimum: number): Id[] {
    return this.all(
      `SELECT m.agent_id FROM memories m JOIN agents a ON a.id = m.agent_id
       WHERE m.state = 'active' AND a.archived = 0 GROUP BY m.agent_id HAVING count(*) >= ?`,
      minimum,
    ).map((l) => s(l.agent_id))
  }

  curatedMemoryIn(agentId: Id): number | null {
    const l = this.um('SELECT memory_curated_at FROM agents WHERE id = ?', agentId)
    return l?.memory_curated_at == null ? null : n(l.memory_curated_at)
  }

  curatedMemoryMark(agentId: Id, t = Date.now()) {
    this.exec('UPDATE agents SET memory_curated_at = ? WHERE id = ?', t, agentId)
  }

  discardEvent(id: Id) {
    this.exec("UPDATE inbound_events SET state = 'discarded' WHERE id = ? AND state = 'pending'", id)
  }

  readyEvents(t = Date.now(), limit = 500): InputEventRecord[] {
    return this.all(
      "SELECT * FROM inbound_events WHERE state = 'pending' AND ready_at <= ? ORDER BY created_at LIMIT ?",
      t,
      limit,
    ).map(toInputEvent)
  }

  hasPendingEvents() {
    return Boolean(this.um("SELECT 1 FROM inbound_events WHERE state = 'pending' LIMIT 1"))
  }

  enableEvents(ids: Id[], runId: Id): number {
    if (!ids.length) return 0
    return this.exec(
      `UPDATE inbound_events SET state = 'processing', run_id = ? WHERE state = 'pending' AND id IN (${ids.map(() => '?').join(',')})`,
      runId,
      ...ids,
    ).changes
  }

  closeEvents(runId: Id, state: 'done' | 'failed') {
    this.exec("UPDATE inbound_events SET state = ? WHERE run_id = ? AND state = 'processing'", state, runId)
  }

  inputEvents(workspaceId: Id, options: { agenteId?: Id; limite?: number } = {}): InputEventRecord[] {
    return this.all(
      `SELECT * FROM inbound_events WHERE workspace_id = ? ${options.agenteId ? 'AND agent_id = ?' : ''}
       ORDER BY created_at DESC LIMIT ?`,
      workspaceId,
      ...(options.agenteId ? [options.agenteId] : []),
      options.limite ?? 100,
    ).map(toInputEvent)
  }

  advanceRoutine(
    id: Id,
    expected: number | null,
    d: { proximaEm: number | null; ativa?: boolean; ultimaEm: number },
  ) {
    return (
      this.exec(
        `UPDATE routines SET next_at = ?, active = coalesce(?, active), last_at = ?, last_state = 'queued'
         WHERE id = ? AND next_at IS ?`,
        d.proximaEm,
        d.ativa === undefined ? null : Number(d.ativa),
        d.ultimaEm,
        id,
        expected,
      ).changes > 0
    )
  }

  usage(workspaceId: Id, since: number) {
    return this.all(
      `SELECT agent_id, count(*) AS runs, sum(input_tokens) AS entrada, sum(output_tokens) AS saida
       FROM runs WHERE workspace_id = ? AND created_at >= ? GROUP BY agent_id`,
      workspaceId,
      since,
    ).map((l) => ({
      agenteId: s(l.agent_id),
      execucoes: n(l.runs),
      entrada: n(l.entrada),
      saida: n(l.saida),
    }))
  }

  aggregateUsage(workspaceId: Id, since: number) {
    return this.all(
      `SELECT provider, model, agent_id, account_id, count(*) AS runs,
        sum(input_tokens) AS entrada, sum(output_tokens) AS saida
       FROM runs WHERE workspace_id = ? AND created_at >= ?
       GROUP BY provider, model, agent_id, account_id ORDER BY runs DESC`,
      workspaceId,
      since,
    ).map((l) => ({
      provedor: or(l.provider) as Provider | null,
      modelo: or(l.model) as string | null,
      agenteId: s(l.agent_id),
      contaId: or(l.account_id) as Id | null,
      execucoes: n(l.runs),
      entrada: n(l.entrada),
      saida: n(l.saida),
    }))
  }

  dailyUsage(workspaceId: Id, since: number) {
    return this.all(
      `SELECT date(created_at / 1000, 'unixepoch', 'localtime') AS dia, agent_id, count(*) AS runs,
        sum(input_tokens) AS entrada, sum(output_tokens) AS saida
       FROM runs WHERE workspace_id = ? AND created_at >= ? GROUP BY dia, agent_id ORDER BY dia`,
      workspaceId,
      since,
    ).map((l) => ({
      dia: s(l.dia),
      agenteId: s(l.agent_id),
      execucoes: n(l.runs),
      entrada: n(l.entrada),
      saida: n(l.saida),
    }))
  }
}
