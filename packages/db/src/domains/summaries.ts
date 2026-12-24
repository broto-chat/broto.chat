import type { Id, InputEventRecord, Run } from '@broto/types'
import { BaseDatabase } from '../base'
import { type Line, n, newId, QUEUE_ORDER, s, toInputEvent, toMessage, toRun } from '../lines'

export class Summaries extends BaseDatabase {
  conversationSummary(conversationId: Id, threadId: Id | null) {
    const l = this.um(
      'SELECT * FROM conversation_summaries WHERE conversation_id = ? AND thread_id = ?',
      conversationId,
      threadId ?? '',
    )
    return l
      ? { texto: s(l.text), ateEm: n(l.until_at), ateId: s(l.until_id), mensagens: n(l.messages) }
      : null
  }

  saveConversationSummary(
    conversationId: Id,
    threadId: Id | null,
    text: string,
    until: { em: number; id: Id },
    messages: number,
  ) {
    this.exec(
      `INSERT INTO conversation_summaries (conversation_id, thread_id, text, until_at, until_id, messages, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (conversation_id, thread_id) DO UPDATE SET text = excluded.text, until_at = excluded.until_at,
         until_id = excluded.until_id, messages = excluded.messages, updated_at = excluded.updated_at`,
      conversationId,
      threadId ?? '',
      text,
      until.em,
      until.id,
      messages,
      Date.now(),
    )
  }

  conversationSearch(conversationId: Id, term: string, limit = 8) {
    const words = term
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((p) => p.length > 2)
      .slice(0, 8)
    if (!words.length) return []
    const search = (together: string) =>
      this.all(
        `SELECT m.* FROM messages_search b JOIN messages m ON m.rowid = b.rowid
         WHERE messages_search MATCH ? AND m.conversation_id = ?
         ORDER BY bm25(messages_search), m.created_at DESC LIMIT ?`,
        words.map((p) => `"${p}"*`).join(together),
        conversationId,
        limit,
      ).map(toMessage)
    const all = search(' ')
    return all.length || words.length < 2 ? all : search(' OR ')
  }

  getFromQueue(owner: string, leaseMs: number): Run | null {
    const now = Date.now()
    const l = this.um(
      `UPDATE runs SET state = 'running', owner = ?, lease_until = ?, updated_at = ?
       WHERE id = (
         SELECT e.id FROM runs e WHERE e.state = 'queued' AND (e.retry_at IS NULL OR e.retry_at <= ?)
           AND NOT EXISTS (SELECT 1 FROM runs o WHERE o.agent_id = e.agent_id AND o.state = 'running')
         ORDER BY ${QUEUE_ORDER} LIMIT 1
       ) AND state = 'queued'
       RETURNING *`,
      owner,
      now + leaseMs,
      now,
      now,
    )
    return l ? toRun(l) : null
  }

  transaction<T>(fn: () => T): T {
    return this.sql.transaction(fn).immediate()
  }

  agentJobs(agentId: Id, limit = 10): Run[] {
    return this.all(
      'SELECT * FROM runs WHERE agent_id = ? AND background = 1 ORDER BY created_at DESC LIMIT ?',
      agentId,
      limit,
    ).map(toRun)
  }

  busyAgents(): Set<Id> {
    return new Set(
      this.all(
        "SELECT DISTINCT agent_id FROM runs WHERE state IN ('queued', 'running') AND background = 0",
      ).map((l) => String(l.agent_id)),
    )
  }

  renewLeases(owner: string, ids: Id[], leaseMs: number) {
    if (!ids.length) return
    this.exec(
      `UPDATE runs SET lease_until = ? WHERE owner = ? AND state = 'running' AND id IN (${ids.map(() => '?').join(',')})`,
      Date.now() + leaseMs,
      owner,
      ...ids,
    )
  }

  runsWithoutOwner(t = Date.now()): Run[] {
    return this.all(
      `SELECT * FROM runs WHERE state = 'running' AND (lease_until IS NULL OR lease_until < ?)`,
      t,
    ).map(toRun)
  }

  returnForQueue(ids: Id[]) {
    let n = 0
    for (const id of ids)
      n += this.exec(
        `UPDATE runs SET state = 'queued', owner = NULL, lease_until = NULL WHERE id = ? AND state = 'running'`,
        id,
      ).changes
    return n
  }

  recoverRuns(t = Date.now()) {
    return this.exec(
      `UPDATE runs SET state = 'queued', owner = NULL WHERE state = 'running' AND (lease_until IS NULL OR lease_until < ?)`,
      t,
    ).changes
  }

  createEvent(
    d: Pick<InputEventRecord, 'workspaceId' | 'agenteId' | 'tipo' | 'texto'> &
      Partial<
        Pick<
          InputEventRecord,
          | 'chave'
          | 'conversaId'
          | 'threadId'
          | 'pessoaId'
          | 'tarefaId'
          | 'rotinaId'
          | 'titulo'
          | 'prontoEm'
          | 'outsideOrigin'
        >
      >,
  ): { evento: InputEventRecord; novo: boolean } {
    const existing = () =>
      d.chave
        ? this.um('SELECT * FROM inbound_events WHERE workspace_id = ? AND key = ?', d.workspaceId, d.chave)
        : null
    const already = existing()
    if (already) return { evento: toInputEvent(already), novo: false }
    const id = newId()
    const now = Date.now()
    const r = this.exec(
      `INSERT OR IGNORE INTO inbound_events (id, workspace_id, agent_id, type, key, conversation_id, thread_id, person_id,
        task_id, routine_id, text, title, ready_at, created_at, outside_origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.agenteId,
      d.tipo,
      d.chave ?? null,
      d.conversaId ?? null,
      d.threadId ?? null,
      d.pessoaId ?? null,
      d.tarefaId ?? null,
      d.rotinaId ?? null,
      d.texto,
      d.titulo ?? '',
      d.prontoEm ?? now,
      now,
      d.outsideOrigin ? 1 : 0,
    )
    if (!r.changes) {
      const other = existing()
      if (other) return { evento: toInputEvent(other), novo: false }
    }
    return {
      evento: toInputEvent(this.um('SELECT * FROM inbound_events WHERE id = ?', id) as Line),
      novo: true,
    }
  }
}
