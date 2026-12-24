import { REACTION_EMOJIS, type Reaction } from '@broto/tipos'
import { agendadas, avisa, conversas, ErroPedido, eu, mensagens } from '../estado'
import { exige, type Pedido, type Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'mensagens': {
      const msg = exige(
        mensagens.find((x) => x.id === r3),
        'Message not found.',
      )
      if (r4 === 'reacao' && m === 'POST') {
        const emoji = String(b.emoji ?? '') as Reaction['emoji']
        if (!(REACTION_EMOJIS as readonly string[]).includes(emoji))
          throw new ErroPedido(400, 'Emoji not in the list.')
        const lista = msg.reacoes ? msg.reacoes.map((r) => ({ ...r, quem: [...r.quem] })) : []
        let r = lista.find((x) => x.emoji === emoji)
        if (!r) {
          r = { emoji, quem: [] }
          lista.push(r)
        }
        const i = r.quem.findIndex((q) => q.tipo === 'person' && q.id === eu.id)
        if (i >= 0) r.quem.splice(i, 1)
        else r.quem.push({ tipo: 'person', id: eu.id })
        msg.reacoes = lista.filter((x) => x.quem.length > 0)
        avisa({ tipo: 'mensagem-alterada', conversaId: msg.conversaId, mensagem: msg })
        return [200, msg]
      }
      if (msg.autorTipo !== 'person' || msg.autorId !== eu.id)
        throw new ErroPedido(403, 'You can only edit your own messages.')
      const texto = String(b.texto ?? '').trim()
      if (!texto) throw new ErroPedido(400, 'Write something.')
      msg.texto = texto
      avisa({ tipo: 'mensagem-alterada', conversaId: msg.conversaId, mensagem: msg })
      return [200, msg]
    }
    case 'agendadas': {
      if (!r3)
        return [
          200,
          agendadas.map((a) => ({ ...a, onde: conversas.find((x) => x.id === a.conversaId)?.nome ?? '' })),
        ]
      const a = exige(agendadas.find((x) => x.id === r3))
      if (m === 'DELETE') {
        a.estado = 'canceled'
        avisa({ tipo: 'agendada', agendada: a })
        return [200, { ...a, onde: '' }]
      }
      if (r4 === 'tentar-de-novo' && m === 'POST') {
        a.estado = 'scheduled'
        a.motivo = null
        a.quando = Date.now() + 60_000
        avisa({ tipo: 'agendada', agendada: a })
        return [200, { ...a, onde: '' }]
      }
      break
    }
  }
  return undefined
}
