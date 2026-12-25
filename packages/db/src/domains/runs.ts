import type { Delegation, Id, Run, RunState } from '@broto/types'
import { BaseDatabase } from '../base'
import { json, newId, or, toDelegation, toRun } from '../lines'

export class Runs extends BaseDatabase {
  runDone(runId: Id, key: string): Id | null {
    return (this.um('SELECT ref FROM run_done WHERE run_id = ? AND "key" = ?', runId, key)?.ref as Id) ?? null
  }

  markRunDone(runId: Id, key: string, ref: Id) {
    this.exec('INSERT OR REPLACE INTO run_done (run_id, "key", ref) VALUES (?, ?, ?)', runId, key, ref)
  }

  createRun(
    d: Pick<Run, 'workspaceId' | 'agenteId' | 'pedido'> &
      Partial<
        Pick<
          Run,
          | 'conversaId'
          | 'threadId'
          | 'tarefaId'
          | 'rotinaId'
          | 'titulo'
          | 'pessoaId'
          | 'segundoPlano'
          | 'outsideOrigin'
        >
      >,
  ): Run {
    const id = newId()
    const now = Date.now()
    const personId =
      d.pessoaId ??
      (this.um('SELECT owner_id FROM agents WHERE id = ?', d.agenteId)?.owner_id as Id | null) ??
      null
    const brain = this.um('SELECT provider, model FROM agents WHERE id = ?', d.agenteId)
    this.exec(
      `INSERT INTO runs (id, workspace_id, agent_id, conversation_id, thread_id, task_id, routine_id, request, title, state, created_at, updated_at, person_id, provider, model, background, outside_origin)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.agenteId,
      d.conversaId ?? null,
      d.threadId ?? null,
      d.tarefaId ?? null,
      d.rotinaId ?? null,
      d.pedido,
      d.titulo ?? d.pedido.slice(0, 80),
      now,
      now,
      personId,
      or(brain?.provider),
      or(brain?.model),
      d.segundoPlano ? 1 : 0,
      d.outsideOrigin ? 1 : 0,
    )
    return this.getRun(id) as Run
  }

  markOutsideOrigin(id: Id) {
    this.exec('UPDATE runs SET outside_origin = 1 WHERE id = ?', id)
  }

  getRun(id: Id): Run | null {
    const l = this.um('SELECT * FROM runs WHERE id = ?', id)
    return l ? toRun(l) : null
  }

  history<T>(id: Id): T[] {
    return json<T[]>(this.um('SELECT history FROM runs WHERE id = ?', id)?.history, [])
  }

  updateRun(
    id: Id,
    d: Partial<
      Pick<
        Run,
        | 'estado'
        | 'passos'
        | 'titulo'
        | 'erro'
        | 'accountFailure'
        | 'delegacaoId'
        | 'tentativas'
        | 'tentarEm'
        | 'contaId'
        | 'provedor'
        | 'modelo'
      >
    > & {
      historico?: unknown[]
      tokens?: { entrada: number; saida: number }
    },
  ) {
    const e = this.getRun(id)
    if (!e) return null
    this.exec(
      `UPDATE runs SET state = ?, steps = ?, title = ?, error = ?, delegation_id = ?, attempts = ?, retry_at = ?,
        account_id = ?, provider = ?, model = ?, account_failure = ?, history = coalesce(?, history),
        input_tokens = input_tokens + ?, output_tokens = output_tokens + ?, updated_at = ? WHERE id = ?`,
      d.estado ?? e.estado,
      JSON.stringify(d.passos ?? e.passos),
      d.titulo ?? e.titulo,
      d.erro === undefined ? e.erro : d.erro,
      d.delegacaoId === undefined ? e.delegacaoId : d.delegacaoId,
      d.tentativas ?? e.tentativas,
      d.tentarEm === undefined ? e.tentarEm : d.tentarEm,
      d.contaId === undefined ? e.contaId : d.contaId,
      d.provedor === undefined ? e.provedor : d.provedor,
      d.modelo === undefined ? e.modelo : d.modelo,
      JSON.stringify(d.accountFailure ?? e.accountFailure) ?? null,
      d.historico ? JSON.stringify(d.historico) : null,
      d.tokens?.entrada ?? 0,
      d.tokens?.saida ?? 0,
      Date.now(),
      id,
    )
    return this.getRun(id)
  }

  runs(
    workspaceId: Id,
    filter: { estados?: RunState[]; agenteId?: Id; rotinaId?: Id; limite?: number } = {},
  ): Run[] {
    const condition = ['workspace_id = ?']
    const p: unknown[] = [workspaceId]
    if (filter.rotinaId) {
      condition.push('routine_id = ?')
      p.push(filter.rotinaId)
    }
    if (filter.estados?.length) {
      condition.push(`state IN (${filter.estados.map(() => '?').join(', ')})`)
      p.push(...filter.estados)
    }
    if (filter.agenteId) {
      condition.push('agent_id = ?')
      p.push(filter.agenteId)
    }
    return this.all(
      `SELECT * FROM runs WHERE ${condition.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
      ...p,
      filter.limite ?? 50,
    ).map(toRun)
  }

  queueNext(): Run | null {
    const l = this.um(
      `SELECT * FROM runs e WHERE e.state = 'queued' AND (e.retry_at IS NULL OR e.retry_at <= ?)
         AND NOT EXISTS (SELECT 1 FROM runs o WHERE o.agent_id = e.agent_id AND o.state = 'running')
       ORDER BY e.created_at LIMIT 1`,
      Date.now(),
    )
    return l ? toRun(l) : null
  }

  createDelegation(
    d: Pick<
      Delegation,
      | 'workspaceId'
      | 'deAgenteId'
      | 'paraAgenteId'
      | 'origemExecucaoId'
      | 'chamadaId'
      | 'conversaId'
      | 'pedido'
      | 'contexto'
      | 'espera'
      | 'profundidade'
      | 'cadeia'
      | 'prazoEm'
    >,
  ): Delegation {
    const id = newId()
    const now = Date.now()
    this.exec(
      `INSERT INTO delegations (id, workspace_id, from_agent_id, to_agent_id, source_run_id, call_id, conversation_id,
        request, context, wait, state, depth, chain, deadline_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.deAgenteId,
      d.paraAgenteId,
      d.origemExecucaoId,
      d.chamadaId,
      d.conversaId,
      d.pedido,
      d.contexto,
      Number(d.espera),
      d.profundidade,
      JSON.stringify(d.cadeia),
      d.prazoEm,
      now,
      now,
    )
    return this.delegation(id) as Delegation
  }

  delegation(id: Id): Delegation | null {
    const l = this.um('SELECT * FROM delegations WHERE id = ?', id)
    return l ? toDelegation(l) : null
  }

  originDelegations(runId: Id): Delegation[] {
    return this.all('SELECT * FROM delegations WHERE source_run_id = ? ORDER BY created_at', runId).map(
      toDelegation,
    )
  }

  delegations(workspaceId: Id, options: { abertas?: boolean; limite?: number } = {}): Delegation[] {
    return this.all(
      `SELECT * FROM delegations WHERE workspace_id = ? ${
        options.abertas ? "AND state IN ('sent', 'working', 'needs_info')" : ''
      } ORDER BY created_at DESC LIMIT ?`,
      workspaceId,
      options.limite ?? 200,
    ).map(toDelegation)
  }

  expiredDelegations(t = Date.now()): Delegation[] {
    return this.all(
      `SELECT * FROM delegations WHERE state IN ('sent', 'working', 'needs_info') AND deadline_at <= ?`,
      t,
    ).map(toDelegation)
  }

  updateDelegation(
    id: Id,
    d: Partial<Pick<Delegation, 'estado' | 'resultado' | 'erro' | 'execucaoId' | 'prazoEm'>>,
  ): Delegation | null {
    const current = this.delegation(id)
    if (!current) return null
    const v = { ...current, ...d }
    this.exec(
      'UPDATE delegations SET state = ?, result = ?, error = ?, run_id = ?, deadline_at = ?, updated_at = ? WHERE id = ?',
      v.estado,
      v.resultado,
      v.erro,
      v.execucaoId,
      v.prazoEm,
      Date.now(),
      id,
    )
    return this.delegation(id)
  }
}
