import { type CardOrigin, type Id, type Message, type RecordedCard, validateCard } from '@broto/types'
import type { Db } from './index'

export const REJECTED_CARD_NOTICE = 'I could not build the card. Continuing in text only.'

export function publicCard(
  db: Db,
  d: {
    workspaceId: Id
    conversaId: Id
    threadId?: Id | null
    agenteId: Id
    pessoaId: Id
    bruto: unknown
    origem: CardOrigin
    texto?: string
  },
): { ok: true; cartao: RecordedCard; mensagem: Message } | { ok: false; mensagem: Message } {
  const v = validateCard(d.bruto, d.origem)
  if (!v.ok) {
    db.register({
      workspaceId: d.workspaceId,
      tipo: 'cartao.recusado',
      atorTipo: 'agent',
      atorId: d.agenteId,
      resumo: `Card refused: ${v.motivo}`,
      dados: { conversaId: d.conversaId },
    })
    const message = db.createMessage({
      conversaId: d.conversaId,
      threadId: d.threadId ?? null,
      autorTipo: 'agent',
      autorId: d.agenteId,
      texto: [d.texto, REJECTED_CARD_NOTICE].filter(Boolean).join('\n'),
    })
    return { ok: false, mensagem: message }
  }
  const card = db.createCard({
    workspaceId: d.workspaceId,
    conversaId: d.conversaId,
    pessoaId: d.pessoaId,
    cartao: v.cartao,
  })
  const message = db.createMessage({
    conversaId: d.conversaId,
    threadId: d.threadId ?? null,
    autorTipo: 'agent',
    autorId: d.agenteId,
    texto: d.texto ?? v.cartao.titulo,
    partes: [{ tipo: 'card', cartaoId: card.id, cartao: v.cartao }],
  })
  db.enableMessageCard(card.id, message.id)
  db.register({
    workspaceId: d.workspaceId,
    tipo: 'cartao.criado',
    atorTipo: 'agent',
    atorId: d.agenteId,
    resumo: `Showed a card (${v.cartao.tipo})`,
    dados: { cartaoId: card.id, conversaId: d.conversaId },
  })
  return { ok: true, cartao: { ...card, mensagemId: message.id }, mensagem: message }
}
