import type { EventoEntrada, Execucao, Id } from '@broto/tipos'
import { BaseBanco } from '../base'
import {
  type Linha,
  n,
  novoId,
  ORDEM_DA_FILA,
  paraEventoEntrada,
  paraExecucao,
  paraMensagem,
  s,
} from '../linhas'

export class Resumos extends BaseBanco {
  resumoConversa(conversaId: Id, threadId: Id | null) {
    const l = this.um(
      'SELECT * FROM conversation_summaries WHERE conversation_id = ? AND thread_id = ?',
      conversaId,
      threadId ?? '',
    )
    return l
      ? { texto: s(l.text), ateEm: n(l.until_at), ateId: s(l.until_id), mensagens: n(l.messages) }
      : null
  }

  salvaResumoConversa(
    conversaId: Id,
    threadId: Id | null,
    texto: string,
    ate: { em: number; id: Id },
    mensagens: number,
  ) {
    this.roda(
      `INSERT INTO conversation_summaries (conversation_id, thread_id, text, until_at, until_id, messages, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (conversation_id, thread_id) DO UPDATE SET text = excluded.text, until_at = excluded.until_at,
         until_id = excluded.until_id, messages = excluded.messages, updated_at = excluded.updated_at`,
      conversaId,
      threadId ?? '',
      texto,
      ate.em,
      ate.id,
      mensagens,
      Date.now(),
    )
  }

  buscaNaConversa(conversaId: Id, termo: string, limite = 8) {
    const palavras = termo
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((p) => p.length > 2)
      .slice(0, 8)
    if (!palavras.length) return []
    const busca = (juntas: string) =>
      this.todos(
        `SELECT m.* FROM messages_search b JOIN messages m ON m.rowid = b.rowid
         WHERE messages_search MATCH ? AND m.conversation_id = ?
         ORDER BY bm25(messages_search), m.created_at DESC LIMIT ?`,
        palavras.map((p) => `"${p}"*`).join(juntas),
        conversaId,
        limite,
      ).map(paraMensagem)
    const todas = busca(' ')
    return todas.length || palavras.length < 2 ? todas : busca(' OR ')
  }

  pegaDaFila(dono: string, leaseMs: number): Execucao | null {
    const agora = Date.now()
    const l = this.um(
      `UPDATE runs SET state = 'running', owner = ?, lease_until = ?, updated_at = ?
       WHERE id = (
         SELECT e.id FROM runs e WHERE e.state = 'queued' AND (e.retry_at IS NULL OR e.retry_at <= ?)
           AND NOT EXISTS (SELECT 1 FROM runs o WHERE o.agent_id = e.agent_id AND o.state = 'running')
         ORDER BY ${ORDEM_DA_FILA} LIMIT 1
       ) AND state = 'queued'
       RETURNING *`,
      dono,
      agora + leaseMs,
      agora,
      agora,
    )
    return l ? paraExecucao(l) : null
  }

  transacao<T>(fn: () => T): T {
    return this.sql.transaction(fn).immediate()
  }

  trabalhosDoAgente(agenteId: Id, limite = 10): Execucao[] {
    return this.todos(
      'SELECT * FROM runs WHERE agent_id = ? AND background = 1 ORDER BY created_at DESC LIMIT ?',
      agenteId,
      limite,
    ).map(paraExecucao)
  }

  agentesOcupados(): Set<Id> {
    return new Set(
      this.todos(
        "SELECT DISTINCT agent_id FROM runs WHERE state IN ('queued', 'running') AND background = 0",
      ).map((l) => String(l.agent_id)),
    )
  }

  renovaLeases(dono: string, ids: Id[], leaseMs: number) {
    if (!ids.length) return
    this.roda(
      `UPDATE runs SET lease_until = ? WHERE owner = ? AND state = 'running' AND id IN (${ids.map(() => '?').join(',')})`,
      Date.now() + leaseMs,
      dono,
      ...ids,
    )
  }

  execucoesSemDono(t = Date.now()): Execucao[] {
    return this.todos(
      `SELECT * FROM runs WHERE state = 'running' AND (lease_until IS NULL OR lease_until < ?)`,
      t,
    ).map(paraExecucao)
  }

  devolveParaFila(ids: Id[]) {
    let n = 0
    for (const id of ids)
      n += this.roda(
        `UPDATE runs SET state = 'queued', owner = NULL, lease_until = NULL WHERE id = ? AND state = 'running'`,
        id,
      ).changes
    return n
  }

  recuperaExecucoes(t = Date.now()) {
    return this.roda(
      `UPDATE runs SET state = 'queued', owner = NULL WHERE state = 'running' AND (lease_until IS NULL OR lease_until < ?)`,
      t,
    ).changes
  }

  criaEvento(
    d: Pick<EventoEntrada, 'workspaceId' | 'agenteId' | 'tipo' | 'texto'> &
      Partial<
        Pick<
          EventoEntrada,
          'chave' | 'conversaId' | 'threadId' | 'pessoaId' | 'tarefaId' | 'rotinaId' | 'titulo' | 'prontoEm'
        >
      >,
  ): { evento: EventoEntrada; novo: boolean } {
    const existente = () =>
      d.chave
        ? this.um('SELECT * FROM inbound_events WHERE workspace_id = ? AND key = ?', d.workspaceId, d.chave)
        : null
    const ja = existente()
    if (ja) return { evento: paraEventoEntrada(ja), novo: false }
    const id = novoId()
    const agora = Date.now()
    const r = this.roda(
      `INSERT OR IGNORE INTO inbound_events (id, workspace_id, agent_id, type, key, conversation_id, thread_id, person_id,
        task_id, routine_id, text, title, ready_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      d.prontoEm ?? agora,
      agora,
    )
    if (!r.changes) {
      const outro = existente()
      if (outro) return { evento: paraEventoEntrada(outro), novo: false }
    }
    return {
      evento: paraEventoEntrada(this.um('SELECT * FROM inbound_events WHERE id = ?', id) as Linha),
      novo: true,
    }
  }
}
