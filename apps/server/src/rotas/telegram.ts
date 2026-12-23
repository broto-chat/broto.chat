import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { corpo, doWs, ErroPedido } from '../http/pedido'

export function rotas({ w, db, telegram, permissoes, exige, exigeFalar }: Contexto) {
  w.get('/telegram', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    return c.json({
      bot: telegram.estado(ws.id),
      podeConfigurar: permissoes(c).has('workspace.ajustes'),
      chats: db
        .chatsTelegram(ws.id)
        .filter((x) => x.pessoaId === p.id)
        .map(({ tokenCifrado: _, tokenHash: __, ...x }) => x),
    })
  })

  w.put('/telegram', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'workspace.ajustes')
    const b = await corpo(
      c,
      z.object({
        token: z
          .string()
          .trim()
          .regex(/^\d{5,15}:[\w-]{30,60}$/, 'Invalid @BotFather token.'),
      }),
    )
    try {
      const r = await telegram.configura(ws.id, b.token)
      db.registra({
        workspaceId: ws.id,
        tipo: 'telegram.bot',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `Connected the Telegram bot @${r.usuario}`,
        dados: { usuario: r.usuario },
      })
      return c.json(r)
    } catch {
      throw new ErroPedido(
        400,
        'Telegram rejected the token. Check that you copied all of it from @BotFather.',
      )
    }
  })

  w.delete('/telegram', (c) => {
    const ws = c.get('workspace')
    exige(c, 'workspace.ajustes')
    telegram.remove(ws.id)
    db.registra({
      workspaceId: ws.id,
      tipo: 'telegram.bot',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: 'Removed the Telegram bot',
      dados: {},
    })
    return c.json({ ok: true })
  })

  w.post('/telegram/link', async (c) => {
    const ws = c.get('workspace')
    const b = await corpo(c, z.object({ agenteId: z.string().min(1) }))
    const a = doWs(db.agente(b.agenteId), ws)
    exigeFalar(c, a)
    const r = telegram.codigo(ws.id, c.get('pessoa').id, a.id)
    if (!r) throw new ErroPedido(409, 'The workspace does not have a Telegram bot yet.')
    return c.json(r)
  })

  w.delete('/telegram/chats/:id', (c) => {
    const ws = c.get('workspace')
    const chat = db.chatsTelegram(ws.id).find((x) => x.id === c.req.param('id'))
    if (!chat || chat.pessoaId !== c.get('pessoa').id) throw new ErroPedido(404, 'Chat not found.')
    telegram.desliga(chat)
    return c.json({ ok: true })
  })
}
