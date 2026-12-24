import type { Attachment, ChatTelegram, Connection, Delivery, Id } from '@broto/tipos'
import { BaseDatabase } from '../base'
import { n, newId, or, s, toConnection, toDelivery } from '../lines'

export class Deliveries extends BaseDatabase {
  enableTelegram(
    d: Omit<ChatTelegram, 'id' | 'criadoEm'> & { tokenCifrado: string; tokenHash: string },
  ): ChatTelegram {
    const id = newId()
    this.exec('DELETE FROM telegram_chats WHERE workspace_id = ? AND chat_id = ?', d.workspaceId, d.chatId)
    this.exec(
      `INSERT INTO telegram_chats (id, workspace_id, person_id, agent_id, conversation_id, chat_id, chat_name, encrypted_token, token_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.pessoaId,
      d.agenteId,
      d.conversaId,
      d.chatId,
      d.nomeChat,
      d.tokenCifrado,
      d.tokenHash,
      Date.now(),
    )
    return this.telegramChats(d.workspaceId).find((x) => x.id === id) as ChatTelegram
  }

  telegramChats(workspaceId: Id): (ChatTelegram & { tokenCifrado: string; tokenHash: string })[] {
    return this.all(
      'SELECT * FROM telegram_chats WHERE workspace_id = ? ORDER BY created_at',
      workspaceId,
    ).map((l) => ({
      id: s(l.id),
      workspaceId: s(l.workspace_id),
      pessoaId: s(l.person_id),
      agenteId: s(l.agent_id),
      conversaId: s(l.conversation_id),
      chatId: s(l.chat_id),
      nomeChat: s(l.chat_name),
      tokenCifrado: s(l.encrypted_token),
      tokenHash: s(l.token_hash),
      criadoEm: n(l.created_at),
    }))
  }

  disableTelegram(id: Id) {
    this.exec('DELETE FROM telegram_chats WHERE id = ?', id)
  }

  createAttachment(d: Omit<Attachment, 'id' | 'criadoEm' | 'mensagemId'>): Attachment {
    const id = newId()
    this.exec(
      `INSERT INTO attachments (id, workspace_id, conversation_id, person_id, name, mime, size, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.conversaId,
      d.pessoaId,
      d.nome,
      d.mime,
      d.tamanho,
      Date.now(),
    )
    return this.attachment(id) as Attachment
  }

  attachment(id: Id): Attachment | null {
    const l = this.um('SELECT * FROM attachments WHERE id = ?', id)
    return l
      ? {
          id: s(l.id),
          workspaceId: s(l.workspace_id),
          conversaId: s(l.conversation_id),
          pessoaId: s(l.person_id),
          mensagemId: or(l.message_id),
          nome: s(l.name),
          mime: s(l.mime),
          tamanho: n(l.size),
          criadoEm: n(l.created_at),
        }
      : null
  }

  useAttachments(ids: Id[], messageId: Id) {
    for (const id of ids)
      this.exec('UPDATE attachments SET message_id = ? WHERE id = ? AND message_id IS NULL', messageId, id)
  }

  createDelivery(d: Omit<Delivery, 'id' | 'criadoEm' | 'fixada'>): Delivery {
    const id = newId()
    this.exec(
      `INSERT INTO deliveries (id, workspace_id, agent_id, run_id, title, format, path, size, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.agenteId,
      d.execucaoId,
      d.titulo,
      d.formato,
      d.caminho,
      d.tamanho,
      Date.now(),
    )
    return this.delivery(id) as Delivery
  }

  delivery(id: Id): Delivery | null {
    const l = this.um('SELECT * FROM deliveries WHERE id = ?', id)
    return l ? toDelivery(l) : null
  }

  deliveries(workspaceId: Id, limit = 30): Delivery[] {
    return this.all(
      'SELECT * FROM deliveries WHERE workspace_id = ? ORDER BY pinned DESC, created_at DESC LIMIT ?',
      workspaceId,
      limit,
    ).map(toDelivery)
  }

  pinDelivery(id: Id, pinned: boolean) {
    this.exec('UPDATE deliveries SET pinned = ? WHERE id = ?', Number(pinned), id)
    return this.delivery(id)
  }

  createConnection(
    d: Pick<
      Connection,
      'workspaceId' | 'app' | 'nome' | 'slug' | 'transporte' | 'url' | 'args' | 'autenticacao'
    >,
  ): Connection {
    const id = newId()
    const now = Date.now()
    this.exec(
      `INSERT INTO connections (id, workspace_id, app, name, slug, transport, url, args, authentication, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.app,
      d.nome.trim(),
      d.slug,
      d.transporte,
      d.url.trim(),
      JSON.stringify(d.args),
      d.autenticacao,
      now,
      now,
    )
    return this.connection(id) as Connection
  }

  connection(id: Id): Connection | null {
    const l = this.um('SELECT * FROM connections WHERE id = ?', id)
    return l ? toConnection(l) : null
  }

  connections(workspaceId: Id): Connection[] {
    return this.all('SELECT * FROM connections WHERE workspace_id = ? ORDER BY created_at', workspaceId).map(
      toConnection,
    )
  }

  freeSlug(workspaceId: Id, base: string) {
    const used = new Set(this.connections(workspaceId).map((c) => c.slug))
    let slug = base || 'app'
    for (let i = 2; used.has(slug); i++) slug = `${base}${i}`
    return slug
  }

  updateConnection(
    id: Id,
    d: Partial<
      Pick<
        Connection,
        'nome' | 'url' | 'args' | 'estado' | 'erro' | 'ferramentas' | 'cabecalhos' | 'autenticacao'
      >
    > & {
      oauthEstado?: string | null
    },
  ) {
    const c = this.connection(id)
    if (!c) return null
    const current = this.um('SELECT oauth_state FROM connections WHERE id = ?', id)
    this.exec(
      `UPDATE connections SET name = ?, url = ?, args = ?, state = ?, error = ?, tools = ?, oauth_state = ?,
       headers = ?, authentication = ?, updated_at = ?
       WHERE id = ?`,
      d.nome ?? c.nome,
      d.url ?? c.url,
      JSON.stringify(d.args ?? c.args),
      d.estado ?? c.estado,
      d.erro === undefined ? c.erro : d.erro,
      JSON.stringify(d.ferramentas ?? c.ferramentas),
      d.oauthEstado === undefined ? (current?.oauth_state ?? null) : d.oauthEstado,
      JSON.stringify(d.cabecalhos ?? c.cabecalhos),
      d.autenticacao ?? c.autenticacao,
      Date.now(),
      id,
    )
    return this.connection(id)
  }

  connectionByOAuthState(state: string): Connection | null {
    const l = this.um('SELECT * FROM connections WHERE oauth_state = ?', state)
    return l ? toConnection(l) : null
  }

  deleteConnection(id: Id) {
    this.exec('DELETE FROM connections WHERE id = ?', id)
    this.exec('DELETE FROM secrets WHERE name LIKE ?', `conexao:${id}%`)
  }
}
