import {
  type Approval,
  type DecisionMethod,
  type DecisionPlace,
  englishTool,
  type Id,
  type Routine,
  type Run,
  type Task,
  type TaskComment,
} from '@broto/types'
import { BaseDatabase } from '../base'
import type { Db } from '../index'
import { n, newId, toApproval, toRoutine, toTask, triggerHash } from '../lines'

export class Approvals extends BaseDatabase {
  createApproval(
    d: Omit<Approval, 'id' | 'estado' | 'decididaPor' | 'decididaEm' | 'criadoEm'> & { chamadaId: string },
  ) {
    const id = newId()
    this.exec(
      `INSERT INTO approvals (id, workspace_id, run_id, agent_id, conversation_id, tool, arguments, call_id,
        title, summary, risk, reason, releasable, irreversible, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.execucaoId,
      d.agenteId,
      d.conversaId,
      englishTool(d.ferramenta),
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
    return this.approval(id) as Approval & { chamadaId: string }
  }

  approval(id: Id) {
    const l = this.um('SELECT * FROM approvals WHERE id = ?', id)
    return l ? toApproval(l) : null
  }

  callApproval(runId: Id, callId: string) {
    const l = this.um(
      'SELECT * FROM approvals WHERE run_id = ? AND call_id = ? ORDER BY created_at DESC LIMIT 1',
      runId,
      callId,
    )
    return l ? toApproval(l) : null
  }

  replyApproval(id: Id, response: string) {
    this.exec("UPDATE approvals SET response = ? WHERE id = ? AND state = 'pending'", response, id)
    return this.approval(id)
  }

  approvals(workspaceId: Id, state?: Approval['estado']) {
    return (
      state
        ? this.all(
            'SELECT * FROM approvals WHERE workspace_id = ? AND state = ? ORDER BY created_at DESC',
            workspaceId,
            state,
          )
        : this.all(
            'SELECT * FROM approvals WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 100',
            workspaceId,
          )
    ).map(toApproval)
  }

  pendingApprovals() {
    return this.all("SELECT * FROM approvals WHERE state = 'pending' ORDER BY created_at LIMIT 500").map(
      toApproval,
    )
  }

  runApprovals(runId: Id) {
    return this.all('SELECT * FROM approvals WHERE run_id = ? ORDER BY created_at', runId).map(toApproval)
  }

  decide(
    id: Id,
    state: 'approved' | 'declined',
    personId: Id,
    where?: DecisionPlace,
    as?: { metodo?: DecisionMethod; segurouMs?: number },
  ) {
    const r = this.exec(
      `UPDATE approvals SET state = ?, decided_by = ?, decided_at = ?, decided_where = ?, decided_method = ?, held_ms = ? WHERE id = ? AND state = 'pending'`,
      state,
      personId,
      Date.now(),
      where ?? null,
      as?.metodo ?? null,
      as?.segurouMs ?? null,
      id,
    )
    return r.changes > 0 ? this.approval(id) : null
  }

  resumeRun(this: Db, id: Id) {
    const r = this.exec(
      `UPDATE runs SET state = 'queued', updated_at = ? WHERE id = ? AND state = 'waiting'`,
      Date.now(),
      id,
    )
    return r.changes > 0 ? this.getRun(id) : null
  }

  expireApproval(id: Id, t = Date.now()) {
    const r = this.exec(
      `UPDATE approvals SET state = 'expired', decided_by = NULL, decided_at = ? WHERE id = ? AND state = 'pending'`,
      t,
      id,
    )
    return r.changes > 0 ? this.approval(id) : null
  }

  createTask(
    d: Pick<Task, 'workspaceId' | 'titulo'> &
      Partial<
        Pick<Task, 'descricao' | 'agenteId' | 'criadaPor' | 'conversaId' | 'estado' | 'prazo' | 'prioridade'>
      >,
  ): Task {
    const id = newId()
    const now = Date.now()
    const number = n(
      this.um('SELECT coalesce(max(number), 0) + 1 AS n FROM tasks WHERE workspace_id = ?', d.workspaceId)?.n,
    )
    this.exec(
      `INSERT INTO tasks (id, workspace_id, number, title, description, state, agent_id, created_by, conversation_id,
        created_at, updated_at, due, priority) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      number,
      d.titulo.trim(),
      d.descricao ?? '',
      d.estado ?? 'todo',
      d.agenteId ?? null,
      d.criadaPor ?? null,
      d.conversaId ?? null,
      now,
      now,
      d.prazo ?? null,
      d.prioridade ?? 'normal',
    )
    return this.task(id) as Task
  }

  task(id: Id): Task | null {
    const l = this.um('SELECT * FROM tasks WHERE id = ?', id)
    return l ? toTask(l) : null
  }

  tasks(workspaceId: Id): Task[] {
    return this.all('SELECT * FROM tasks WHERE workspace_id = ? ORDER BY number DESC', workspaceId).map(
      toTask,
    )
  }

  updateTask(
    id: Id,
    d: Partial<
      Pick<
        Task,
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
    const t = this.task(id)
    if (!t) return null
    this.exec(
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
    return this.task(id)
  }

  commentTask(id: Id, c: Omit<TaskComment, 'id' | 'em'>) {
    const t = this.task(id)
    if (!t) return null
    const fresh: TaskComment = { ...c, id: newId(), em: Date.now() }
    return this.updateTask(id, { comentarios: [...t.comentarios, fresh] })
  }

  deleteTask(id: Id) {
    this.exec('DELETE FROM tasks WHERE id = ?', id)
  }

  createRoutine(
    d: Pick<Routine, 'workspaceId' | 'agenteId' | 'nome' | 'quando' | 'instrucao'> &
      Partial<Pick<Routine, 'conversaId' | 'proximaEm' | 'gatilho' | 'token' | 'createdBy'>> & {
        limitedTo?: Id | null
        tokenBy?: Id | null
      },
  ): Routine {
    const id = newId()
    this.exec(
      `INSERT INTO routines (id, workspace_id, agent_id, name, schedule, instruction, conversation_id, active, next_at, created_at, trigger_type, token_hash, limited_to, token_by, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.agenteId,
      d.nome.trim(),
      d.quando.trim(),
      d.instrucao,
      d.conversaId ?? null,
      d.proximaEm ?? null,
      Date.now(),
      d.gatilho ?? 'schedule',
      d.token ? triggerHash(d.token) : null,
      d.limitedTo ?? null,
      d.token ? (d.tokenBy ?? null) : null,
      d.createdBy ?? null,
    )
    return { ...(this.routine(id) as Routine), token: d.token ?? null }
  }

  swapRoutineToken(id: Id, token: string, by: Id): Routine | null {
    const r = this.um("SELECT id FROM routines WHERE id = ? AND trigger_type = 'webhook'", id)
    if (!r) return null
    this.exec(
      'UPDATE routines SET token_hash = ?, token = NULL, token_by = ? WHERE id = ?',
      triggerHash(token),
      by,
      id,
    )
    return { ...(this.routine(id) as Routine), token }
  }

  routineByToken(token: string): Routine | null {
    const l = this.um(
      "SELECT * FROM routines WHERE token_hash = ? AND trigger_type = 'webhook'",
      triggerHash(token),
    )
    return l ? toRoutine(l) : null
  }

  routine(id: Id): Routine | null {
    const l = this.um('SELECT * FROM routines WHERE id = ?', id)
    return l ? toRoutine(l) : null
  }

  routines(workspaceId: Id): Routine[] {
    return this.all('SELECT * FROM routines WHERE workspace_id = ? ORDER BY next_at', workspaceId).map(
      toRoutine,
    )
  }

  activeGithubRoutines(): Routine[] {
    return this.all("SELECT * FROM routines WHERE trigger_type = 'github' AND active = 1").map(toRoutine)
  }

  expiredRoutines(now: number): Routine[] {
    return this.all(
      'SELECT * FROM routines WHERE active = 1 AND next_at IS NOT NULL AND next_at <= ?',
      now,
    ).map(toRoutine)
  }

  updateRoutine(
    id: Id,
    d: Partial<
      Pick<
        Routine,
        | 'nome'
        | 'quando'
        | 'instrucao'
        | 'ativa'
        | 'proximaEm'
        | 'ultimaEm'
        | 'ultimoEstado'
        | 'conversaId'
        | 'trustedSource'
      >
    > & { limitedTo?: Id | null; stoppedAt?: null },
  ) {
    const r = this.routine(id)
    if (!r) return null
    const x = { ...r, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    if (x.instrucao !== r.instrucao) x.trustedSource = false
    this.exec(
      `UPDATE routines SET name = ?, schedule = ?, instruction = ?, active = ?, next_at = ?, last_at = ?, last_state = ?, conversation_id = ?, trusted_source = ?, limited_to = ?, stopped_at = ?
       WHERE id = ?`,
      x.nome,
      x.quando,
      x.instrucao,
      Number(x.ativa),
      x.proximaEm,
      x.ultimaEm,
      x.ultimoEstado,
      x.conversaId,
      Number(x.trustedSource ?? false),
      x.limitedTo ?? null,
      x.stoppedAt ?? null,
      id,
    )
    return this.routine(id)
  }

  deleteRoutine(this: Db, id: Id): Run[] {
    let stopped: Run[] = []
    this.transaction(() => {
      this.exec(
        `UPDATE inbound_events SET state = 'discarded'
         WHERE routine_id = ? AND state = 'pending' AND type IN ('routine', 'webhook')`,
        id,
      )
      const notStarted = this.all(
        `SELECT id FROM runs r WHERE routine_id = ? AND state = 'queued' AND history = '[]'
         AND NOT EXISTS (SELECT 1 FROM effects WHERE run_id = r.id)`,
        id,
      ).map((l) => l.id as Id)
      stopped = notStarted.map((runId) => {
        this.closeEvents(runId, 'failed')
        return this.updateRun(runId, { estado: 'stopped' }) as Run
      })
      this.exec('DELETE FROM routines WHERE id = ?', id)
    })
    return stopped
  }
}
