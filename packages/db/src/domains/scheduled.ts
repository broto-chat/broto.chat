import type { Id, Message, Part, Reaction, ScheduledMessage } from '@broto/types'
import { BaseDatabase } from '../base'
import { json, n, newId, s, toMessage, toScheduled } from '../lines'

export class Scheduled extends BaseDatabase {
  createScheduled(
    d: Pick<ScheduledMessage, 'workspaceId' | 'conversaId' | 'threadId' | 'pessoaId' | 'texto' | 'quando'>,
  ) {
    const id = newId()
    this.exec(
      `INSERT INTO scheduled_messages (id, workspace_id, conversation_id, thread_id, person_id, text, send_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.conversaId,
      d.threadId,
      d.pessoaId,
      d.texto,
      d.quando,
      Date.now(),
    )
    return this.scheduled(id) as ScheduledMessage
  }

  scheduled(id: Id): ScheduledMessage | null {
    const l = this.um('SELECT * FROM scheduled_messages WHERE id = ?', id)
    return l ? toScheduled(l) : null
  }

  scheduledOf(workspaceId: Id, personId: Id, since = Date.now() - 7 * 86_400_000): ScheduledMessage[] {
    return this.all(
      `SELECT * FROM scheduled_messages WHERE workspace_id = ? AND person_id = ?
       AND (state = 'scheduled' OR coalesce(sent_at, created_at) >= ?) ORDER BY send_at LIMIT 200`,
      workspaceId,
      personId,
      since,
    ).map(toScheduled)
  }

  scheduledExpired(now: number, limit = 50): ScheduledMessage[] {
    return this.all(
      "SELECT * FROM scheduled_messages WHERE state = 'scheduled' AND send_at <= ? ORDER BY send_at LIMIT ?",
      now,
      limit,
    ).map(toScheduled)
  }

  changeScheduled(
    id: Id,
    ofOf: ScheduledMessage['estado'],
    target: Partial<
      Pick<ScheduledMessage, 'estado' | 'motivo' | 'mensagemId' | 'enviadaEm' | 'texto' | 'quando'>
    >,
  ) {
    const fields: string[] = []
    const args: unknown[] = []
    const map = {
      estado: 'state',
      motivo: 'reason',
      mensagemId: 'message_id',
      enviadaEm: 'sent_at',
      texto: 'text',
      quando: 'send_at',
    } as const
    for (const [k, column] of Object.entries(map)) {
      const v = target[k as keyof typeof target]
      if (v !== undefined) {
        fields.push(`${column} = ?`)
        args.push(v)
      }
    }
    if (!fields.length) return false
    const r = this.exec(
      `UPDATE scheduled_messages SET ${fields.join(', ')} WHERE id = ? AND state = ?`,
      ...args,
      id,
      ofOf,
    )
    return r.changes > 0
  }

  message(id: Id): Message | null {
    const l = this.um('SELECT * FROM messages WHERE id = ?', id)
    return l ? (this.withReactions([toMessage(l)])[0] ?? null) : null
  }

  stoppedMessage(conversationId: Id, runId: Id): Message | null {
    const l = this.um(
      `SELECT * FROM messages WHERE conversation_id = ? AND run_id = ? AND author_type = 'system'
       ORDER BY created_at DESC, rowid DESC LIMIT 1`,
      conversationId,
      runId,
    )
    return l ? toMessage(l) : null
  }

  unansweredMessage(conversationId: Id, runId: Id): Message | null {
    const l = this.um(
      `SELECT * FROM messages WHERE conversation_id = ? AND run_id = ? AND author_type = 'agent'
       ORDER BY created_at DESC, rowid DESC LIMIT 1`,
      conversationId,
      runId,
    )
    return l ? toMessage(l) : null
  }

  protected withReactions(ms: Message[]): Message[] {
    if (ms.length === 0) return ms
    const by = new Map<Id, Reaction[]>()
    for (let i = 0; i < ms.length; i += 500) {
      const ids = ms.slice(i, i + 500).map((m) => m.id)
      const lines = this.all(
        `SELECT message_id, author_type, author_id, emoji FROM reactions
         WHERE message_id IN (${ids.map(() => '?').join(',')}) ORDER BY created_at, rowid`,
        ...ids,
      )
      for (const l of lines) {
        const list = by.get(s(l.message_id)) ?? []
        const emoji = s(l.emoji) as Reaction['emoji']
        let r = list.find((x) => x.emoji === emoji)
        if (!r) {
          r = { emoji, quem: [] }
          list.push(r)
        }
        r.quem.push({ tipo: s(l.author_type) as 'person' | 'agent', id: s(l.author_id) })
        by.set(s(l.message_id), list)
      }
    }
    return ms.map((m) => {
      const r = by.get(m.id)
      return r ? { ...m, reacoes: r } : m
    })
  }

  agentReactedSince(agentId: Id, conversationId: Id, since: number) {
    return Boolean(
      this.um(
        `SELECT 1 AS x FROM reactions r JOIN messages m ON m.id = r.message_id
         WHERE r.author_type = 'agent' AND r.author_id = ? AND m.conversation_id = ? AND r.created_at >= ? LIMIT 1`,
        agentId,
        conversationId,
        since,
      ),
    )
  }

  toggleReaction(messageId: Id, author: { tipo: 'person' | 'agent'; id: Id }, emoji: string, by?: boolean) {
    const has = this.um(
      'SELECT 1 AS x FROM reactions WHERE message_id = ? AND author_type = ? AND author_id = ? AND emoji = ?',
      messageId,
      author.tipo,
      author.id,
      emoji,
    )
    const wants = by ?? !has
    if (wants && !has)
      this.exec(
        'INSERT INTO reactions (message_id, author_type, author_id, emoji, created_at) VALUES (?, ?, ?, ?, ?)',
        messageId,
        author.tipo,
        author.id,
        emoji,
        Date.now(),
      )
    else if (!wants && has)
      this.exec(
        'DELETE FROM reactions WHERE message_id = ? AND author_type = ? AND author_id = ? AND emoji = ?',
        messageId,
        author.tipo,
        author.id,
        emoji,
      )
    return wants
  }

  updateMessage(id: Id, d: { texto?: string; partes?: Part[] }) {
    const m = this.message(id)
    if (!m) return null
    this.exec(
      'UPDATE messages SET text = ?, parts = ? WHERE id = ?',
      d.texto ?? m.texto,
      JSON.stringify(d.partes ?? m.partes),
      id,
    )
    return this.message(id)
  }

  messages(
    conversationId: Id,
    options: { threadId?: Id | null; antes?: number; limite?: number } = {},
  ): Message[] {
    const limit = options.limite ?? 100
    const before = options.antes ?? Number.MAX_SAFE_INTEGER
    const lines = options.threadId
      ? this.all(
          'SELECT * FROM messages WHERE conversation_id = ? AND (thread_id = ? OR id = ?) ORDER BY created_at',
          conversationId,
          options.threadId,
          options.threadId,
        )
      : this.all(
          `SELECT m.*, (SELECT count(*) FROM messages r WHERE r.thread_id = m.id) AS replies
           FROM messages m WHERE m.conversation_id = ? AND m.thread_id IS NULL AND m.created_at < ?
           ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?`,
          conversationId,
          before,
          limit,
        ).reverse()
    return this.withReactions(lines.map(toMessage))
  }

  messagesWithMention(workspaceId: Id, since: number, limit = 400): Message[] {
    return this.all(
      `SELECT m.* FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE c.workspace_id = ? AND m.created_at >= ? AND m.text LIKE '%@%'
       ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?`,
      workspaceId,
      since,
      limit,
    ).map(toMessage)
  }

  messagesWithOpenChoice(workspaceId: Id, since: number, limit = 100): Message[] {
    return this.all(
      `SELECT m.* FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE c.workspace_id = ? AND m.created_at >= ? AND m.author_type = 'agent'
         AND (m.parts LIKE '%"tipo":"choices"%' OR m.parts LIKE '%"tipo":"escolhas"%') AND m.parts NOT LIKE '%"resposta":%'
         AND NOT EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = m.conversation_id
           AND coalesce(x.thread_id, '') = coalesce(m.thread_id, '') AND x.author_type = 'person'
           AND x.created_at > m.created_at)
       ORDER BY m.created_at DESC LIMIT ?`,
      workspaceId,
      since,
      limit,
    ).map(toMessage)
  }

  threadsResponsesOf(workspaceId: Id, personId: Id, since: number, limit = 300): Message[] {
    return this.all(
      `SELECT m.* FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE c.workspace_id = ? AND m.thread_id IS NOT NULL AND m.created_at >= ?
         AND NOT (m.author_type = 'person' AND m.author_id = ?)
         AND EXISTS (SELECT 1 FROM messages x WHERE x.author_type = 'person' AND x.author_id = ?
           AND (x.id = m.thread_id OR x.thread_id = m.thread_id))
       ORDER BY m.created_at DESC LIMIT ?`,
      workspaceId,
      since,
      personId,
      personId,
      limit,
    ).map(toMessage)
  }

  inboxState(workspaceId: Id, personId: Id): { vistaEm: number; arquivadas: string[] } {
    const l = this.um('SELECT * FROM inboxes WHERE workspace_id = ? AND person_id = ?', workspaceId, personId)
    return l ? { vistaEm: n(l.seen_at), arquivadas: json(l.archived, []) } : { vistaEm: 0, arquivadas: [] }
  }

  changeInbox(workspaceId: Id, personId: Id, d: Partial<{ vistaEm: number; arquivadas: string[] }>) {
    const x = { ...this.inboxState(workspaceId, personId), ...d }
    this.exec(
      `INSERT INTO inboxes (workspace_id, person_id, seen_at, archived) VALUES (?, ?, ?, ?)
       ON CONFLICT (workspace_id, person_id) DO UPDATE SET seen_at = excluded.seen_at, archived = excluded.archived`,
      workspaceId,
      personId,
      x.vistaEm,
      JSON.stringify(x.arquivadas.slice(-500)),
    )
    return this.inboxState(workspaceId, personId)
  }

  visit(
    workspaceId: Id,
    personId: Id,
    device: string,
  ): { ultimaVisita: number; dispensadoEm: number } | null {
    const l = this.um(
      'SELECT * FROM visits WHERE workspace_id = ? AND person_id = ? AND device = ?',
      workspaceId,
      personId,
      device,
    )
    return l ? { ultimaVisita: n(l.last_visit), dispensadoEm: n(l.dismissed_at) } : null
  }

  markVisit(
    workspaceId: Id,
    personId: Id,
    device: string,
    d: { ultimaVisita?: number; dispensadoEm?: number },
  ) {
    const x = { ultimaVisita: 0, dispensadoEm: 0, ...this.visit(workspaceId, personId, device), ...d }
    this.exec(
      `INSERT INTO visits (workspace_id, person_id, device, last_visit, dismissed_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (workspace_id, person_id, device) DO UPDATE SET last_visit = excluded.last_visit, dismissed_at = excluded.dismissed_at`,
      workspaceId,
      personId,
      device,
      x.ultimaVisita,
      x.dispensadoEm,
    )
  }
}
