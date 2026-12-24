import {
  type Access,
  type Agent,
  type ChannelException,
  type Conversation,
  type ConversationReductions,
  type Id,
  type Message,
  type Participant,
  type ResponseMode,
  validReductions,
  type Watcher,
} from '@broto/tipos'
import { BaseBanco } from '../base'
import { n, novoId, ou, paraConversa, paraMensagem, paraVigia, s } from '../linhas'

export class Conversas extends BaseBanco {
  criaConversa(
    workspaceId: Id,
    tipo: Conversation['tipo'],
    nome: string,
    participantes: Participant[],
    d: { descricao?: string; agenteId?: Id | null } = {},
  ) {
    const c: Conversation = {
      id: novoId(),
      workspaceId,
      tipo,
      nome: nome.trim(),
      descricao: d.descricao ?? '',
      agenteId: d.agenteId ?? null,
      criadoEm: Date.now(),
    }
    this.sql.transaction(() => {
      this.roda(
        'INSERT INTO conversations (id, workspace_id, type, name, description, agent_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        c.id,
        workspaceId,
        tipo,
        c.nome,
        c.descricao,
        c.agenteId,
        c.criadoEm,
      )
      for (const p of participantes) this.adicionaParticipante(c.id, p)
    })()
    return c
  }

  adicionaParticipante(conversaId: Id, p: Participant) {
    this.roda('INSERT OR IGNORE INTO participants VALUES (?, ?, ?)', conversaId, p.tipo, p.id)
  }

  removeParticipante(conversaId: Id, p: Participant) {
    this.roda(
      'DELETE FROM participants WHERE conversation_id = ? AND type = ? AND ref_id = ?',
      conversaId,
      p.tipo,
      p.id,
    )
  }

  canais(workspaceId: Id): Conversation[] {
    return this.todos(
      "SELECT * FROM conversations WHERE workspace_id = ? AND type = 'channel'",
      workspaceId,
    ).map(paraConversa)
  }

  conversa(id: Id): Conversation | null {
    const l = this.um('SELECT * FROM conversations WHERE id = ?', id)
    return l ? paraConversa(l) : null
  }

  agentesDasConversasDe(workspaceId: Id, pessoaId: Id): Id[] {
    return this.todos(
      `SELECT DISTINCT a.ref_id FROM participants a JOIN participants eu ON eu.conversation_id = a.conversation_id
       JOIN conversations c ON c.id = a.conversation_id
       WHERE c.workspace_id = ? AND eu.type = 'person' AND eu.ref_id = ? AND a.type = 'agent'`,
      workspaceId,
      pessoaId,
    ).map((l) => s(l.ref_id))
  }

  participantes(conversaId: Id): Participant[] {
    return this.todos('SELECT type, ref_id FROM participants WHERE conversation_id = ?', conversaId).map(
      (l) => ({
        tipo: s(l.type) as Participant['tipo'],
        id: s(l.ref_id),
      }),
    )
  }

  conversasDe(workspaceId: Id, pessoaId: Id): Conversation[] {
    return this.todos(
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
      pessoaId,
      pessoaId,
      workspaceId,
      pessoaId,
    ).map(paraConversa)
  }

  diretaComAgente(workspaceId: Id, pessoaId: Id, agenteId: Id): Conversation | null {
    const l = this.um(
      `SELECT c.* FROM conversations c JOIN participants p ON p.conversation_id = c.id
       WHERE c.workspace_id = ? AND c.type = 'direct' AND c.quick = 0 AND c.agent_id = ? AND p.type = 'person' AND p.ref_id = ?`,
      workspaceId,
      agenteId,
      pessoaId,
    )
    return l ? paraConversa(l) : null
  }

  conversaRapida(workspaceId: Id, pessoaId: Id): Conversation | null {
    const l = this.um(
      `SELECT c.* FROM conversations c JOIN participants p ON p.conversation_id = c.id
       WHERE c.workspace_id = ? AND c.quick = 1 AND p.type = 'person' AND p.ref_id = ?
       ORDER BY c.created_at LIMIT 1`,
      workspaceId,
      pessoaId,
    )
    return l ? paraConversa(l) : null
  }

  criaConversaRapida(workspaceId: Id, pessoaId: Id, agente: Agent): Conversation {
    const c = this.criaConversa(
      workspaceId,
      'direct',
      'Quick chat',
      [
        { tipo: 'person', id: pessoaId },
        { tipo: 'agent', id: agente.id },
      ],
      { agenteId: agente.id },
    )
    this.roda('UPDATE conversations SET quick = 1 WHERE id = ?', c.id)
    return { ...c, rapida: true }
  }

  marcaLida(conversaId: Id, pessoaId: Id) {
    this.roda(
      'INSERT INTO reads VALUES (?, ?, ?) ON CONFLICT (conversation_id, person_id) DO UPDATE SET read_at = excluded.read_at',
      conversaId,
      pessoaId,
      Date.now(),
    )
  }

  atualizaConversa(
    id: Id,
    d: {
      nome?: string
      descricao?: string
      permissoes?: ChannelException[]
      arquivada?: boolean
      respostas?: Record<Id, ResponseMode>
    },
  ) {
    const c = this.conversa(id)
    if (!c) return null
    this.roda(
      'UPDATE conversations SET name = ?, description = ?, permissions = ?, archived = ?, replies = ? WHERE id = ?',
      d.nome?.trim() || c.nome,
      d.descricao ?? c.descricao,
      JSON.stringify(d.permissoes ?? c.permissoes ?? []),
      (d.arquivada ?? c.arquivada) ? 1 : 0,
      JSON.stringify(d.respostas ?? c.respostas ?? {}),
      id,
    )
    return this.conversa(id)
  }

  apagaConversa(id: Id) {
    this.roda('DELETE FROM conversations WHERE id = ?', id)
  }

  reducoesConversa(conversaId: Id, agenteId: Id): ConversationReductions | null {
    try {
      const linhas = this.todos(
        'SELECT group_name, access FROM conversation_scope WHERE conversation_id = ? AND agent_id = ?',
        conversaId,
        agenteId,
      )
      return validReductions(Object.fromEntries(linhas.map((l) => [s(l.group_name), s(l.access)])))
    } catch {
      return null
    }
  }

  reducaoConversa(
    conversaId: Id,
    agenteId: Id,
    grupo: string,
  ): { acesso: Access; anterior: Access | null; pessoaId: Id | null; criadoEm: number } | null {
    const l = this.um(
      'SELECT * FROM conversation_scope WHERE conversation_id = ? AND agent_id = ? AND group_name = ?',
      conversaId,
      agenteId,
      grupo,
    )
    if (!l) return null
    return {
      acesso: s(l.access) as Access,
      anterior: ou(l.previous) as Access | null,
      pessoaId: ou(l.person_id),
      criadoEm: n(l.created_at),
    }
  }

  reduzConversa(conversaId: Id, agenteId: Id, grupo: string, acesso: Access, pessoaId: Id) {
    const antes = this.reducaoConversa(conversaId, agenteId, grupo)
    this.roda(
      `INSERT INTO conversation_scope (conversation_id, agent_id, group_name, access, previous, person_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (conversation_id, agent_id, group_name)
       DO UPDATE SET access = excluded.access, previous = excluded.previous,
         person_id = excluded.person_id, created_at = excluded.created_at`,
      conversaId,
      agenteId,
      grupo,
      acesso,
      antes?.acesso ?? null,
      pessoaId,
      Date.now(),
    )
  }

  voltaReducaoConversa(conversaId: Id, agenteId: Id, grupo: string) {
    const r = this.reducaoConversa(conversaId, agenteId, grupo)
    if (!r) return
    if (r.anterior)
      this.roda(
        'UPDATE conversation_scope SET access = ?, previous = NULL, person_id = NULL, created_at = 0 WHERE conversation_id = ? AND agent_id = ? AND group_name = ?',
        r.anterior,
        conversaId,
        agenteId,
        grupo,
      )
    else
      this.roda(
        'DELETE FROM conversation_scope WHERE conversation_id = ? AND agent_id = ? AND group_name = ?',
        conversaId,
        agenteId,
        grupo,
      )
  }

  criaMensagem(
    d: Omit<Message, 'id' | 'criadoEm' | 'partes' | 'threadId' | 'execucaoId'> &
      Partial<Pick<Message, 'partes' | 'threadId' | 'execucaoId'>>,
  ): Message {
    const m: Message = {
      id: novoId(),
      conversaId: d.conversaId,
      threadId: d.threadId ?? null,
      autorTipo: d.autorTipo,
      autorId: d.autorId,
      texto: d.texto,
      partes: d.partes ?? [],
      execucaoId: d.execucaoId ?? null,
      criadoEm: Date.now(),
    }
    this.roda(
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

  buscaMensagens(
    workspaceId: Id,
    pessoaId: Id,
    consulta: string,
    o: { autorId?: Id; conversaId?: Id; limite?: number } = {},
  ): { mensagem: Message; trecho: string }[] {
    const palavras = consulta
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((x) => x.length > 1)
      .slice(0, 12)
    if (!palavras.length) return []
    const filtros: string[] = []
    const args: unknown[] = []
    if (o.autorId) {
      filtros.push('AND m.author_id = ?')
      args.push(o.autorId)
    }
    if (o.conversaId) {
      filtros.push('AND m.conversation_id = ?')
      args.push(o.conversaId)
    }
    return this.todos(
      `SELECT m.*, snippet(messages_search, 0, char(2), char(3), '…', 16) AS trecho
       FROM messages_search b JOIN messages m ON m.rowid = b.rowid
       JOIN conversations c ON c.id = m.conversation_id
       WHERE messages_search MATCH ? AND c.workspace_id = ? AND m.author_type != 'system'
         AND EXISTS (SELECT 1 FROM participants p
                     WHERE p.conversation_id = m.conversation_id AND p.type = 'person' AND p.ref_id = ?)
         ${filtros.join(' ')}
       ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?`,
      palavras.map((x) => `"${x}"*`).join(' '),
      workspaceId,
      pessoaId,
      ...args,
      Math.min(o.limite ?? 30, 100),
    ).map((l) => ({ mensagem: paraMensagem(l), trecho: s(l.trecho).replace(/\s+/g, ' ').trim() }))
  }

  mensagensComEnqueteAberta(): Message[] {
    return this.todos(
      `SELECT * FROM messages WHERE (parts LIKE '%"tipo":"poll"%' OR parts LIKE '%"tipo":"enquete"%') AND parts LIKE '%"fechada":false%'`,
    ).map(paraMensagem)
  }

  criaVigia(v: Omit<Watcher, 'id' | 'estado' | 'criadoEm' | 'disparouEm'> & { tokenHash?: string }): Watcher {
    const id = novoId()
    this.roda(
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
    return this.vigia(id) as Watcher
  }

  vigia(id: Id): Watcher | null {
    const l = this.um('SELECT * FROM watchers WHERE id = ?', id)
    return l ? paraVigia(l) : null
  }

  vigiaDoToken(tokenHash: string): Watcher | null {
    const l = this.um("SELECT * FROM watchers WHERE token_hash = ? AND state = 'active'", tokenHash)
    return l ? paraVigia(l) : null
  }

  vigiasVencidas(agora: number, limite = 100): Watcher[] {
    return this.todos(
      "SELECT * FROM watchers WHERE state = 'active' AND next_at <= ? ORDER BY next_at LIMIT ?",
      agora,
      limite,
    ).map(paraVigia)
  }

  vigiasDoAgente(agenteId: Id, soAtivas = true): Watcher[] {
    return this.todos(
      `SELECT * FROM watchers WHERE agent_id = ? ${soAtivas ? "AND state = 'active'" : ''} ORDER BY created_at DESC LIMIT 50`,
      agenteId,
    ).map(paraVigia)
  }

  atualizaVigia(id: Id, d: Partial<Pick<Watcher, 'estado' | 'proximaEm' | 'alvo' | 'disparouEm'>>) {
    const campos: string[] = []
    const args: unknown[] = []
    if (d.estado) campos.push('state = ?') && args.push(d.estado)
    if (d.proximaEm !== undefined) campos.push('next_at = ?') && args.push(d.proximaEm)
    if (d.alvo) campos.push('target = ?') && args.push(JSON.stringify(d.alvo))
    if (d.disparouEm !== undefined) campos.push('fired_at = ?') && args.push(d.disparouEm)
    if (campos.length) this.roda(`UPDATE watchers SET ${campos.join(', ')} WHERE id = ?`, ...args, id)
    return this.vigia(id)
  }
}
