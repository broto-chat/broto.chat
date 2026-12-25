import {
  type Access,
  type Agent,
  type ChannelException,
  type Conversation,
  type ConversationReductions,
  englishGroup,
  englishText,
  type Id,
  type Message,
  type Participant,
  type ResponseMode,
  validReductions,
  type Watcher,
} from '@broto/types'
import { BaseDatabase } from '../base'
import { n, newId, or, s, toConversation, toMessage, toWatcher } from '../lines'

const englishAccessOrNull = (v: string | null) =>
  (v === null ? null : englishText('conversation_scope.previous', v)) as Access | null

export class Conversations extends BaseDatabase {
  createConversation(
    workspaceId: Id,
    type: Conversation['tipo'],
    name: string,
    participants: Participant[],
    d: { descricao?: string; agenteId?: Id | null } = {},
  ) {
    const c: Conversation = {
      id: newId(),
      workspaceId,
      tipo: type,
      nome: name.trim(),
      descricao: d.descricao ?? '',
      agenteId: d.agenteId ?? null,
      criadoEm: Date.now(),
    }
    this.sql.transaction(() => {
      this.exec(
        'INSERT INTO conversations (id, workspace_id, type, name, description, agent_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        c.id,
        workspaceId,
        type,
        c.nome,
        c.descricao,
        c.agenteId,
        c.criadoEm,
      )
      for (const p of participants) this.addParticipant(c.id, p)
    })()
    return c
  }

  addParticipant(conversationId: Id, p: Participant): boolean {
    return (
      this.exec('INSERT OR IGNORE INTO participants VALUES (?, ?, ?)', conversationId, p.tipo, p.id).changes >
      0
    )
  }

  removeParticipant(conversationId: Id, p: Participant) {
    this.exec(
      'DELETE FROM participants WHERE conversation_id = ? AND type = ? AND ref_id = ?',
      conversationId,
      p.tipo,
      p.id,
    )
  }

  channels(workspaceId: Id): Conversation[] {
    return this.all(
      "SELECT * FROM conversations WHERE workspace_id = ? AND type = 'channel'",
      workspaceId,
    ).map(toConversation)
  }

  conversation(id: Id): Conversation | null {
    const l = this.um('SELECT * FROM conversations WHERE id = ?', id)
    return l ? toConversation(l) : null
  }

  conversationAgentsOf(workspaceId: Id, personId: Id): Id[] {
    return this.all(
      `SELECT DISTINCT a.ref_id FROM participants a JOIN participants eu ON eu.conversation_id = a.conversation_id
       JOIN conversations c ON c.id = a.conversation_id
       WHERE c.workspace_id = ? AND eu.type = 'person' AND eu.ref_id = ? AND a.type = 'agent'`,
      workspaceId,
      personId,
    ).map((l) => s(l.ref_id))
  }

  participates(conversationId: Id, personId: Id): boolean {
    return this.participants(conversationId).some((p) => p.tipo === 'person' && p.id === personId)
  }

  participants(conversationId: Id): Participant[] {
    return this.all('SELECT type, ref_id FROM participants WHERE conversation_id = ?', conversationId).map(
      (l) => ({
        tipo: s(l.type) as Participant['tipo'],
        id: s(l.ref_id),
      }),
    )
  }

  conversationsOf(workspaceId: Id, personId: Id): Conversation[] {
    return this.all(
      `SELECT c.*,
        (SELECT max(created_at) FROM messages m WHERE m.conversation_id = c.id AND m.thread_id IS NULL) AS last_at,
        (SELECT text FROM messages m WHERE m.conversation_id = c.id AND m.thread_id IS NULL
          ORDER BY m.created_at DESC LIMIT 1) AS previa_texto,
        (SELECT author_type FROM messages m WHERE m.conversation_id = c.id AND m.thread_id IS NULL
          ORDER BY m.created_at DESC LIMIT 1) AS previa_autor_tipo,
        (SELECT author_id FROM messages m WHERE m.conversation_id = c.id AND m.thread_id IS NULL
          ORDER BY m.created_at DESC LIMIT 1) AS previa_autor_id,
        (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id AND m.thread_id IS NULL
          AND m.created_at > coalesce((SELECT read_at FROM reads l WHERE l.conversation_id = c.id AND l.person_id = ?), 0)
          AND NOT (m.author_type = 'person' AND m.author_id = ?)) AS nao_lidas
      FROM conversations c
      WHERE c.workspace_id = ? AND EXISTS (
        SELECT 1 FROM participants p WHERE p.conversation_id = c.id AND p.type = 'person' AND p.ref_id = ?)
      ORDER BY c.type, c.name`,
      personId,
      personId,
      workspaceId,
      personId,
    ).map(toConversation)
  }

  directWithAgent(workspaceId: Id, personId: Id, agentId: Id): Conversation | null {
    const l = this.um(
      `SELECT c.* FROM conversations c JOIN participants p ON p.conversation_id = c.id
       WHERE c.workspace_id = ? AND c.type = 'direct' AND c.quick = 0 AND c.agent_id = ? AND p.type = 'person' AND p.ref_id = ?`,
      workspaceId,
      agentId,
      personId,
    )
    return l ? toConversation(l) : null
  }

  fastConversation(workspaceId: Id, personId: Id): Conversation | null {
    const l = this.um(
      `SELECT c.* FROM conversations c JOIN participants p ON p.conversation_id = c.id
       WHERE c.workspace_id = ? AND c.quick = 1 AND p.type = 'person' AND p.ref_id = ?
       ORDER BY c.created_at LIMIT 1`,
      workspaceId,
      personId,
    )
    return l ? toConversation(l) : null
  }

  createFastConversation(workspaceId: Id, personId: Id, agent: Agent): Conversation {
    const c = this.createConversation(
      workspaceId,
      'direct',
      'Quick chat',
      [
        { tipo: 'person', id: personId },
        { tipo: 'agent', id: agent.id },
      ],
      { agenteId: agent.id },
    )
    this.exec('UPDATE conversations SET quick = 1 WHERE id = ?', c.id)
    return { ...c, rapida: true }
  }

  readMark(conversationId: Id, personId: Id) {
    this.exec(
      'INSERT INTO reads VALUES (?, ?, ?) ON CONFLICT (conversation_id, person_id) DO UPDATE SET read_at = excluded.read_at',
      conversationId,
      personId,
      Date.now(),
    )
  }

  updateConversation(
    id: Id,
    d: {
      nome?: string
      descricao?: string
      permissoes?: ChannelException[]
      arquivada?: boolean
      respostas?: Record<Id, ResponseMode>
    },
  ) {
    const c = this.conversation(id)
    if (!c) return null
    this.exec(
      'UPDATE conversations SET name = ?, description = ?, permissions = ?, archived = ?, replies = ? WHERE id = ?',
      d.nome?.trim() || c.nome,
      d.descricao ?? c.descricao,
      JSON.stringify(d.permissoes ?? c.permissoes ?? []),
      (d.arquivada ?? c.arquivada) ? 1 : 0,
      JSON.stringify(d.respostas ?? c.respostas ?? {}),
      id,
    )
    return this.conversation(id)
  }

  deleteConversation(id: Id) {
    this.exec('DELETE FROM conversations WHERE id = ?', id)
  }

  conversationReductions(conversationId: Id, agentId: Id): ConversationReductions | null {
    try {
      const lines = this.all(
        'SELECT group_name, access FROM conversation_scope WHERE conversation_id = ? AND agent_id = ?',
        conversationId,
        agentId,
      )
      return validReductions(
        Object.fromEntries(
          lines.map((l) => [s(l.group_name), englishText('conversation_scope.access', s(l.access))]),
        ),
      )
    } catch {
      return null
    }
  }

  conversationReduction(
    conversationId: Id,
    agentId: Id,
    groupId: string,
  ): { acesso: Access; anterior: Access | null; pessoaId: Id | null; criadoEm: number } | null {
    const group = englishGroup(groupId)
    const l = this.um(
      'SELECT * FROM conversation_scope WHERE conversation_id = ? AND agent_id = ? AND group_name = ?',
      conversationId,
      agentId,
      group,
    )
    if (!l) return null
    return {
      acesso: englishText('conversation_scope.access', s(l.access)) as Access,
      anterior: englishAccessOrNull(or(l.previous)),
      pessoaId: or(l.person_id),
      criadoEm: n(l.created_at),
    }
  }

  reduceConversation(conversationId: Id, agentId: Id, groupId: string, access: Access, personId: Id) {
    const group = englishGroup(groupId)
    const before = this.conversationReduction(conversationId, agentId, group)
    this.exec(
      `INSERT INTO conversation_scope (conversation_id, agent_id, group_name, access, previous, person_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (conversation_id, agent_id, group_name)
       DO UPDATE SET access = excluded.access, previous = excluded.previous,
         person_id = excluded.person_id, created_at = excluded.created_at`,
      conversationId,
      agentId,
      group,
      access,
      before?.acesso ?? null,
      personId,
      Date.now(),
    )
  }

  conversationReductionRollback(conversationId: Id, agentId: Id, groupId: string) {
    const group = englishGroup(groupId)
    const r = this.conversationReduction(conversationId, agentId, group)
    if (!r) return
    if (r.anterior)
      this.exec(
        'UPDATE conversation_scope SET access = ?, previous = NULL, person_id = NULL, created_at = 0 WHERE conversation_id = ? AND agent_id = ? AND group_name = ?',
        r.anterior,
        conversationId,
        agentId,
        group,
      )
    else
      this.exec(
        'DELETE FROM conversation_scope WHERE conversation_id = ? AND agent_id = ? AND group_name = ?',
        conversationId,
        agentId,
        group,
      )
  }

  createMessage(
    d: Omit<Message, 'id' | 'criadoEm' | 'partes' | 'threadId' | 'execucaoId'> &
      Partial<Pick<Message, 'partes' | 'threadId' | 'execucaoId'>>,
  ): Message {
    const m: Message = {
      id: newId(),
      conversaId: d.conversaId,
      threadId: d.threadId ?? null,
      autorTipo: d.autorTipo,
      autorId: d.autorId,
      texto: d.texto,
      partes: d.partes ?? [],
      execucaoId: d.execucaoId ?? null,
      criadoEm: Date.now(),
    }
    this.exec(
      'INSERT INTO messages VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      m.id,
      m.conversaId,
      m.threadId,
      m.autorTipo,
      m.autorId,
      m.texto,
      JSON.stringify(m.partes),
      m.execucaoId,
      m.criadoEm,
    )
    return m
  }

  messageSearch(
    workspaceId: Id,
    personId: Id,
    query: string,
    o: { autorId?: Id; conversaId?: Id; limite?: number } = {},
  ): { mensagem: Message; trecho: string }[] {
    const words = query
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((x) => x.length > 1)
      .slice(0, 12)
    if (!words.length) return []
    const filters: string[] = []
    const args: unknown[] = []
    if (o.autorId) {
      filters.push('AND m.author_id = ?')
      args.push(o.autorId)
    }
    if (o.conversaId) {
      filters.push('AND m.conversation_id = ?')
      args.push(o.conversaId)
    }
    return this.all(
      `SELECT m.*, snippet(messages_search, 0, char(2), char(3), '…', 16) AS trecho
       FROM messages_search b JOIN messages m ON m.rowid = b.rowid
       JOIN conversations c ON c.id = m.conversation_id
       WHERE messages_search MATCH ? AND c.workspace_id = ? AND m.author_type != 'system'
         AND EXISTS (SELECT 1 FROM participants p
                     WHERE p.conversation_id = m.conversation_id AND p.type = 'person' AND p.ref_id = ?)
         ${filters.join(' ')}
       ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?`,
      words.map((x) => `"${x}"*`).join(' '),
      workspaceId,
      personId,
      ...args,
      Math.min(o.limite ?? 30, 100),
    ).map((l) => ({ mensagem: toMessage(l), trecho: s(l.trecho).replace(/\s+/g, ' ').trim() }))
  }

  messagesWithOpenPoll(): Message[] {
    return this.all(
      `SELECT * FROM messages WHERE (parts LIKE '%"tipo":"poll"%' OR parts LIKE '%"tipo":"enquete"%') AND parts LIKE '%"fechada":false%'`,
    ).map(toMessage)
  }

  createWatcher(
    v: Omit<Watcher, 'id' | 'estado' | 'criadoEm' | 'disparouEm'> & { tokenHash?: string },
  ): Watcher {
    const id = newId()
    this.exec(
      `INSERT INTO watchers (id, workspace_id, agent_id, conversation_id, thread_id, person_id, type, target, reason, state,
         next_at, expires_at, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`,
      id,
      v.workspaceId,
      v.agenteId,
      v.conversaId,
      v.threadId,
      v.pessoaId,
      v.tipo,
      JSON.stringify(v.alvo),
      v.motivo,
      v.proximaEm,
      v.expiraEm,
      v.tokenHash ?? null,
      Date.now(),
    )
    return this.watcher(id) as Watcher
  }

  watcher(id: Id): Watcher | null {
    const l = this.um('SELECT * FROM watchers WHERE id = ?', id)
    return l ? toWatcher(l) : null
  }

  tokenWatcher(tokenHash: string): Watcher | null {
    const l = this.um("SELECT * FROM watchers WHERE token_hash = ? AND state = 'active'", tokenHash)
    return l ? toWatcher(l) : null
  }

  expiredWatchers(now: number, limit = 100): Watcher[] {
    return this.all(
      "SELECT * FROM watchers WHERE state = 'active' AND next_at <= ? ORDER BY next_at LIMIT ?",
      now,
      limit,
    ).map(toWatcher)
  }

  agentWatchers(agentId: Id, activeOnly = true): Watcher[] {
    return this.all(
      `SELECT * FROM watchers WHERE agent_id = ? ${activeOnly ? "AND state = 'active'" : ''} ORDER BY created_at DESC LIMIT 50`,
      agentId,
    ).map(toWatcher)
  }

  updateWatcher(id: Id, d: Partial<Pick<Watcher, 'estado' | 'proximaEm' | 'alvo' | 'disparouEm'>>) {
    const fields: string[] = []
    const args: unknown[] = []
    if (d.estado) fields.push('state = ?') && args.push(d.estado)
    if (d.proximaEm !== undefined) fields.push('next_at = ?') && args.push(d.proximaEm)
    if (d.alvo) fields.push('target = ?') && args.push(JSON.stringify(d.alvo))
    if (d.disparouEm !== undefined) fields.push('fired_at = ?') && args.push(d.disparouEm)
    if (fields.length) this.exec(`UPDATE watchers SET ${fields.join(', ')} WHERE id = ?`, ...args, id)
    return this.watcher(id)
  }
}
