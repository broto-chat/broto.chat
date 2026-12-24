import { type Card, type CardActionResult, EXPIRE_CARD_MS, type Id, type RecordedCard } from '@broto/tipos'
import { BaseDatabase } from '../base'
import { type Line, n, newId, or, s } from '../lines'

export class Cards extends BaseDatabase {
  protected toCard(l: Line): RecordedCard {
    const expired = n(l.expires_at) <= Date.now()
    const state = s(l.state) as RecordedCard['estado']
    return {
      id: s(l.id),
      workspaceId: s(l.workspace_id),
      conversaId: s(l.conversation_id),
      mensagemId: or(l.message_id),
      pessoaId: s(l.person_id),
      estado: state === 'open' && expired ? 'expired' : state,
      cartao: JSON.parse(s(l.content)) as Card,
      criadoEm: n(l.created_at),
      expiraEm: n(l.expires_at),
    }
  }

  createCard(d: {
    workspaceId: Id
    conversaId: Id
    mensagemId?: Id | null
    pessoaId: Id
    cartao: Card
  }): RecordedCard {
    const id = newId()
    const now = Date.now()
    this.exec(
      'INSERT INTO cards (id, workspace_id, conversation_id, message_id, person_id, state, content, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      d.workspaceId,
      d.conversaId,
      d.mensagemId ?? null,
      d.pessoaId,
      'open',
      JSON.stringify(d.cartao),
      now,
      now + EXPIRE_CARD_MS,
    )
    return this.card(id) as RecordedCard
  }

  card(id: Id): RecordedCard | null {
    const l = this.um('SELECT * FROM cards WHERE id = ?', id)
    return l ? this.toCard(l) : null
  }

  enableMessageCard(id: Id, messageId: Id) {
    this.exec('UPDATE cards SET message_id = ? WHERE id = ?', messageId, id)
  }

  runCardAction(
    cardId: Id,
    actionId: string,
    personId: Id,
    compute: (c: RecordedCard) => CardActionResult | null,
    resolve: boolean,
  ):
    | { ok: true; resultado: CardActionResult; repetida: boolean }
    | { ok: false; motivo: 'sem_cartao' | 'sem_acao' | 'fechado' } {
    return this.sql.transaction(() => {
      const c = this.card(cardId)
      if (!c) return { ok: false as const, motivo: 'sem_cartao' as const }
      const before = this.um(
        'SELECT result FROM card_actions WHERE card_id = ? AND action_id = ?',
        cardId,
        actionId,
      )
      if (before)
        return {
          ok: true as const,
          resultado: JSON.parse(s(before.result)) as CardActionResult,
          repetida: true,
        }
      if (c.estado !== 'open') return { ok: false as const, motivo: 'fechado' as const }
      const r = compute(c)
      if (!r) return { ok: false as const, motivo: 'sem_acao' as const }
      this.exec(
        'INSERT INTO card_actions (card_id, action_id, person_id, result, created_at) VALUES (?, ?, ?, ?, ?)',
        cardId,
        actionId,
        personId,
        JSON.stringify(r),
        Date.now(),
      )
      if (resolve) this.exec("UPDATE cards SET state = 'resolved' WHERE id = ?", cardId)
      return { ok: true as const, resultado: r, repetida: false }
    })()
  }
}
