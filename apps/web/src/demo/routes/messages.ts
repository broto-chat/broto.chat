import { REACTION_EMOJIS, type Reaction } from '@broto/types'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { conversations, eu, messages, notify, RequestError, scheduled } from '../state'

export function messagesRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'mensagens': {
      const msg = ensure(
        messages.find((x) => x.id === r3),
        'Message not found.',
      )
      if (r4 === 'reacao' && m === 'POST') {
        const emoji = String(b.emoji ?? '') as Reaction['emoji']
        if (!(REACTION_EMOJIS as readonly string[]).includes(emoji))
          throw new RequestError(400, 'Emoji not in the list.')
        const list = msg.reacoes ? msg.reacoes.map((r) => ({ ...r, quem: [...r.quem] })) : []
        let r = list.find((x) => x.emoji === emoji)
        if (!r) {
          r = { emoji, quem: [] }
          list.push(r)
        }
        const i = r.quem.findIndex((q) => q.tipo === 'person' && q.id === eu.id)
        if (i >= 0) r.quem.splice(i, 1)
        else r.quem.push({ tipo: 'person', id: eu.id })
        msg.reacoes = list.filter((x) => x.quem.length > 0)
        notify({ tipo: 'mensagem-alterada', conversaId: msg.conversaId, mensagem: msg })
        return [200, msg]
      }
      if (msg.autorTipo !== 'person' || msg.autorId !== eu.id)
        throw new RequestError(403, 'You can only edit your own messages.')
      const text = String(b.texto ?? '').trim()
      if (!text) throw new RequestError(400, 'Write something.')
      msg.texto = text
      notify({ tipo: 'mensagem-alterada', conversaId: msg.conversaId, mensagem: msg })
      return [200, msg]
    }
    case 'agendadas': {
      if (!r3)
        return [
          200,
          scheduled.map((a) => ({
            ...a,
            onde: conversations.find((x) => x.id === a.conversaId)?.nome ?? '',
          })),
        ]
      const a = ensure(scheduled.find((x) => x.id === r3))
      if (m === 'DELETE') {
        a.estado = 'canceled'
        notify({ tipo: 'agendada', agendada: a })
        return [200, { ...a, onde: '' }]
      }
      if (r4 === 'restaurar' && m === 'POST') {
        a.estado = a.motivo ? 'failed' : 'scheduled'
        notify({ tipo: 'agendada', agendada: a })
        return [200, { ...a, onde: '' }]
      }
      if (r4 === 'tentar-de-novo' && m === 'POST') {
        a.estado = 'scheduled'
        a.motivo = null
        a.quando = Date.now() + 60_000
        notify({ tipo: 'agendada', agendada: a })
        return [200, { ...a, onde: '' }]
      }
      break
    }
  }
  return undefined
}
