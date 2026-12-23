import type { Id, Mensagem, MensagemAgendada, Parte, Reacao } from '@broto/tipos'
import { BaseBanco } from '../base'
import { json, n, novoId, paraAgendada, paraMensagem, s } from '../linhas'

export class Agendadas extends BaseBanco {
  criaAgendada(
    d: Pick<MensagemAgendada, 'workspaceId' | 'conversaId' | 'threadId' | 'pessoaId' | 'texto' | 'quando'>,
  ) {
    const id = novoId()
    this.roda(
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
    return this.agendada(id) as MensagemAgendada
  }

  agendada(id: Id): MensagemAgendada | null {
    const l = this.um('SELECT * FROM scheduled_messages WHERE id = ?', id)
    return l ? paraAgendada(l) : null
  }

  agendadasDa(workspaceId: Id, pessoaId: Id, desde = Date.now() - 7 * 86_400_000): MensagemAgendada[] {
    return this.todos(
      `SELECT * FROM scheduled_messages WHERE workspace_id = ? AND person_id = ?
       AND (state = 'scheduled' OR coalesce(sent_at, created_at) >= ?) ORDER BY send_at LIMIT 200`,
      workspaceId,
      pessoaId,
      desde,
    ).map(paraAgendada)
  }

  agendadasVencidas(agora: number, limite = 50): MensagemAgendada[] {
    return this.todos(
      "SELECT * FROM scheduled_messages WHERE state = 'scheduled' AND send_at <= ? ORDER BY send_at LIMIT ?",
      agora,
      limite,
    ).map(paraAgendada)
  }

  mudaAgendada(
    id: Id,
    de: MensagemAgendada['estado'],
    para: Partial<
      Pick<MensagemAgendada, 'estado' | 'motivo' | 'mensagemId' | 'enviadaEm' | 'texto' | 'quando'>
    >,
  ) {
    const campos: string[] = []
    const args: unknown[] = []
    const mapa = {
      estado: 'state',
      motivo: 'reason',
      mensagemId: 'message_id',
      enviadaEm: 'sent_at',
      texto: 'text',
      quando: 'send_at',
    } as const
    for (const [k, col] of Object.entries(mapa)) {
      const v = para[k as keyof typeof para]
      if (v !== undefined) {
        campos.push(`${col} = ?`)
        args.push(v)
      }
    }
    if (!campos.length) return false
    const r = this.roda(
      `UPDATE scheduled_messages SET ${campos.join(', ')} WHERE id = ? AND state = ?`,
      ...args,
      id,
      de,
    )
    return r.changes > 0
  }

  mensagem(id: Id): Mensagem | null {
    const l = this.um('SELECT * FROM messages WHERE id = ?', id)
    return l ? (this.comReacoes([paraMensagem(l)])[0] ?? null) : null
  }

  protected comReacoes(ms: Mensagem[]): Mensagem[] {
    if (ms.length === 0) return ms
    const por = new Map<Id, Reacao[]>()
    for (let i = 0; i < ms.length; i += 500) {
      const ids = ms.slice(i, i + 500).map((m) => m.id)
      const linhas = this.todos(
        `SELECT message_id, author_type, author_id, emoji FROM reactions
         WHERE message_id IN (${ids.map(() => '?').join(',')}) ORDER BY created_at, rowid`,
        ...ids,
      )
      for (const l of linhas) {
        const lista = por.get(s(l.message_id)) ?? []
        const emoji = s(l.emoji) as Reacao['emoji']
        let r = lista.find((x) => x.emoji === emoji)
        if (!r) {
          r = { emoji, quem: [] }
          lista.push(r)
        }
        r.quem.push({ tipo: s(l.author_type) as 'person' | 'agent', id: s(l.author_id) })
        por.set(s(l.message_id), lista)
      }
    }
    return ms.map((m) => {
      const r = por.get(m.id)
      return r ? { ...m, reacoes: r } : m
    })
  }

  agenteReagiuDesde(agenteId: Id, conversaId: Id, desde: number) {
    return Boolean(
      this.um(
        `SELECT 1 AS x FROM reactions r JOIN messages m ON m.id = r.message_id
         WHERE r.author_type = 'agent' AND r.author_id = ? AND m.conversation_id = ? AND r.created_at >= ? LIMIT 1`,
        agenteId,
        conversaId,
        desde,
      ),
    )
  }

  alternaReacao(mensagemId: Id, autor: { tipo: 'person' | 'agent'; id: Id }, emoji: string, por?: boolean) {
    const tem = this.um(
      'SELECT 1 AS x FROM reactions WHERE message_id = ? AND author_type = ? AND author_id = ? AND emoji = ?',
      mensagemId,
      autor.tipo,
      autor.id,
      emoji,
    )
    const quer = por ?? !tem
    if (quer && !tem)
      this.roda(
        'INSERT INTO reactions (message_id, author_type, author_id, emoji, created_at) VALUES (?, ?, ?, ?, ?)',
        mensagemId,
        autor.tipo,
        autor.id,
        emoji,
        Date.now(),
      )
    else if (!quer && tem)
      this.roda(
        'DELETE FROM reactions WHERE message_id = ? AND author_type = ? AND author_id = ? AND emoji = ?',
        mensagemId,
        autor.tipo,
        autor.id,
        emoji,
      )
    return quer
  }

  atualizaMensagem(id: Id, d: { texto?: string; partes?: Parte[] }) {
    const m = this.mensagem(id)
    if (!m) return null
    this.roda(
      'UPDATE messages SET text = ?, parts = ? WHERE id = ?',
      d.texto ?? m.texto,
      JSON.stringify(d.partes ?? m.partes),
      id,
    )
    return this.mensagem(id)
  }

  mensagens(
    conversaId: Id,
    opcoes: { threadId?: Id | null; antes?: number; limite?: number } = {},
  ): Mensagem[] {
    const limite = opcoes.limite ?? 100
    const antes = opcoes.antes ?? Number.MAX_SAFE_INTEGER
    const linhas = opcoes.threadId
      ? this.todos(
          'SELECT * FROM messages WHERE conversation_id = ? AND (thread_id = ? OR id = ?) ORDER BY created_at',
          conversaId,
          opcoes.threadId,
          opcoes.threadId,
        )
      : this.todos(
          `SELECT m.*, (SELECT count(*) FROM messages r WHERE r.thread_id = m.id) AS replies
           FROM messages m WHERE m.conversation_id = ? AND m.thread_id IS NULL AND m.created_at < ?
           ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?`,
          conversaId,
          antes,
          limite,
        ).reverse()
    return this.comReacoes(linhas.map(paraMensagem))
  }

  mensagensComMencao(workspaceId: Id, desde: number, limite = 400): Mensagem[] {
    return this.todos(
      `SELECT m.* FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE c.workspace_id = ? AND m.created_at >= ? AND m.text LIKE '%@%'
       ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?`,
      workspaceId,
      desde,
      limite,
    ).map(paraMensagem)
  }

  mensagensComEscolhaAberta(workspaceId: Id, desde: number, limite = 100): Mensagem[] {
    return this.todos(
      `SELECT m.* FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE c.workspace_id = ? AND m.created_at >= ? AND m.author_type = 'agent'
         AND (m.parts LIKE '%"tipo":"choices"%' OR m.parts LIKE '%"tipo":"escolhas"%') AND m.parts NOT LIKE '%"resposta":%'
         AND NOT EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = m.conversation_id
           AND coalesce(x.thread_id, '') = coalesce(m.thread_id, '') AND x.author_type = 'person'
           AND x.created_at > m.created_at)
       ORDER BY m.created_at DESC LIMIT ?`,
      workspaceId,
      desde,
      limite,
    ).map(paraMensagem)
  }

  respostasNasThreadsDa(workspaceId: Id, pessoaId: Id, desde: number, limite = 300): Mensagem[] {
    return this.todos(
      `SELECT m.* FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE c.workspace_id = ? AND m.thread_id IS NOT NULL AND m.created_at >= ?
         AND NOT (m.author_type = 'person' AND m.author_id = ?)
         AND EXISTS (SELECT 1 FROM messages x WHERE x.author_type = 'person' AND x.author_id = ?
           AND (x.id = m.thread_id OR x.thread_id = m.thread_id))
       ORDER BY m.created_at DESC LIMIT ?`,
      workspaceId,
      desde,
      pessoaId,
      pessoaId,
      limite,
    ).map(paraMensagem)
  }

  estadoCaixa(workspaceId: Id, pessoaId: Id): { vistaEm: number; arquivadas: string[] } {
    const l = this.um('SELECT * FROM inboxes WHERE workspace_id = ? AND person_id = ?', workspaceId, pessoaId)
    return l ? { vistaEm: n(l.seen_at), arquivadas: json(l.archived, []) } : { vistaEm: 0, arquivadas: [] }
  }

  mudaCaixa(workspaceId: Id, pessoaId: Id, d: Partial<{ vistaEm: number; arquivadas: string[] }>) {
    const x = { ...this.estadoCaixa(workspaceId, pessoaId), ...d }
    this.roda(
      `INSERT INTO inboxes (workspace_id, person_id, seen_at, archived) VALUES (?, ?, ?, ?)
       ON CONFLICT (workspace_id, person_id) DO UPDATE SET seen_at = excluded.seen_at, archived = excluded.archived`,
      workspaceId,
      pessoaId,
      x.vistaEm,
      JSON.stringify(x.arquivadas.slice(-500)),
    )
    return this.estadoCaixa(workspaceId, pessoaId)
  }

  visita(
    workspaceId: Id,
    pessoaId: Id,
    dispositivo: string,
  ): { ultimaVisita: number; dispensadoEm: number } | null {
    const l = this.um(
      'SELECT * FROM visits WHERE workspace_id = ? AND person_id = ? AND device = ?',
      workspaceId,
      pessoaId,
      dispositivo,
    )
    return l ? { ultimaVisita: n(l.last_visit), dispensadoEm: n(l.dismissed_at) } : null
  }

  marcaVisita(
    workspaceId: Id,
    pessoaId: Id,
    dispositivo: string,
    d: { ultimaVisita?: number; dispensadoEm?: number },
  ) {
    const x = { ultimaVisita: 0, dispensadoEm: 0, ...this.visita(workspaceId, pessoaId, dispositivo), ...d }
    this.roda(
      `INSERT INTO visits (workspace_id, person_id, device, last_visit, dismissed_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (workspace_id, person_id, device) DO UPDATE SET last_visit = excluded.last_visit, dismissed_at = excluded.dismissed_at`,
      workspaceId,
      pessoaId,
      dispositivo,
      x.ultimaVisita,
      x.dispensadoEm,
    )
  }
}
