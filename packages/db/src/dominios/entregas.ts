import type { Attachment, ChatTelegram, Connection, Delivery, Id } from '@broto/tipos'
import { BaseBanco } from '../base'
import { n, novoId, ou, paraConexao, paraEntrega, s } from '../linhas'

export class Entregas extends BaseBanco {
  ligaTelegram(
    d: Omit<ChatTelegram, 'id' | 'criadoEm'> & { tokenCifrado: string; tokenHash: string },
  ): ChatTelegram {
    const id = novoId()
    this.roda('DELETE FROM telegram_chats WHERE workspace_id = ? AND chat_id = ?', d.workspaceId, d.chatId)
    this.roda(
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
    return this.chatsTelegram(d.workspaceId).find((x) => x.id === id) as ChatTelegram
  }

  chatsTelegram(workspaceId: Id): (ChatTelegram & { tokenCifrado: string; tokenHash: string })[] {
    return this.todos(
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

  desligaTelegram(id: Id) {
    this.roda('DELETE FROM telegram_chats WHERE id = ?', id)
  }

  criaAnexo(d: Omit<Attachment, 'id' | 'criadoEm' | 'mensagemId'>): Attachment {
    const id = novoId()
    this.roda(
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
    return this.anexo(id) as Attachment
  }

  anexo(id: Id): Attachment | null {
    const l = this.um('SELECT * FROM attachments WHERE id = ?', id)
    return l
      ? {
          id: s(l.id),
          workspaceId: s(l.workspace_id),
          conversaId: s(l.conversation_id),
          pessoaId: s(l.person_id),
          mensagemId: ou(l.message_id),
          nome: s(l.name),
          mime: s(l.mime),
          tamanho: n(l.size),
          criadoEm: n(l.created_at),
        }
      : null
  }

  usaAnexos(ids: Id[], mensagemId: Id) {
    for (const id of ids)
      this.roda('UPDATE attachments SET message_id = ? WHERE id = ? AND message_id IS NULL', mensagemId, id)
  }

  criaEntrega(d: Omit<Delivery, 'id' | 'criadoEm' | 'fixada'>): Delivery {
    const id = novoId()
    this.roda(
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
    return this.entrega(id) as Delivery
  }

  entrega(id: Id): Delivery | null {
    const l = this.um('SELECT * FROM deliveries WHERE id = ?', id)
    return l ? paraEntrega(l) : null
  }

  entregas(workspaceId: Id, limite = 30): Delivery[] {
    return this.todos(
      'SELECT * FROM deliveries WHERE workspace_id = ? ORDER BY pinned DESC, created_at DESC LIMIT ?',
      workspaceId,
      limite,
    ).map(paraEntrega)
  }

  fixaEntrega(id: Id, fixada: boolean) {
    this.roda('UPDATE deliveries SET pinned = ? WHERE id = ?', Number(fixada), id)
    return this.entrega(id)
  }

  criaConexao(
    d: Pick<
      Connection,
      'workspaceId' | 'app' | 'nome' | 'slug' | 'transporte' | 'url' | 'args' | 'autenticacao'
    >,
  ): Connection {
    const id = novoId()
    const agora = Date.now()
    this.roda(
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
      agora,
      agora,
    )
    return this.conexao(id) as Connection
  }

  conexao(id: Id): Connection | null {
    const l = this.um('SELECT * FROM connections WHERE id = ?', id)
    return l ? paraConexao(l) : null
  }

  conexoes(workspaceId: Id): Connection[] {
    return this.todos(
      'SELECT * FROM connections WHERE workspace_id = ? ORDER BY created_at',
      workspaceId,
    ).map(paraConexao)
  }

  slugLivre(workspaceId: Id, base: string) {
    const usados = new Set(this.conexoes(workspaceId).map((c) => c.slug))
    let slug = base || 'app'
    for (let i = 2; usados.has(slug); i++) slug = `${base}${i}`
    return slug
  }

  atualizaConexao(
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
    const c = this.conexao(id)
    if (!c) return null
    const atual = this.um('SELECT oauth_state FROM connections WHERE id = ?', id)
    this.roda(
      `UPDATE connections SET name = ?, url = ?, args = ?, state = ?, error = ?, tools = ?, oauth_state = ?,
       headers = ?, authentication = ?, updated_at = ?
       WHERE id = ?`,
      d.nome ?? c.nome,
      d.url ?? c.url,
      JSON.stringify(d.args ?? c.args),
      d.estado ?? c.estado,
      d.erro === undefined ? c.erro : d.erro,
      JSON.stringify(d.ferramentas ?? c.ferramentas),
      d.oauthEstado === undefined ? (atual?.oauth_state ?? null) : d.oauthEstado,
      JSON.stringify(d.cabecalhos ?? c.cabecalhos),
      d.autenticacao ?? c.autenticacao,
      Date.now(),
      id,
    )
    return this.conexao(id)
  }

  conexaoPorEstadoOAuth(estado: string): Connection | null {
    const l = this.um('SELECT * FROM connections WHERE oauth_state = ?', estado)
    return l ? paraConexao(l) : null
  }

  apagaConexao(id: Id) {
    this.roda('DELETE FROM connections WHERE id = ?', id)
    this.roda('DELETE FROM secrets WHERE name LIKE ?', `conexao:${id}%`)
  }
}
