import type { Contexto } from '../http/contexto'
import { ErroPedido } from '../http/pedido'

export function rotas({ app, db, motor }: Contexto) {
  app.post('/api/gatilho/:token', async (c) => {
    const r = db.rotinaPorToken(c.req.param('token'))
    if (!r?.ativa) throw new ErroPedido(404, 'Trigger not found.')
    const texto = (await c.req.text().catch(() => '')).slice(0, 8000)
    const entrega =
      c.req.header('idempotency-key') ??
      c.req.header('x-idempotency-key') ??
      c.req.header('x-github-delivery') ??
      c.req.header('x-event-id') ??
      c.req.header('webhook-id') ??
      null
    const d = motor.disparaRotina(r, texto, entrega ? entrega.slice(0, 200) : null, true)
    if (!d) throw new ErroPedido(404, "This routine's agent no longer exists.")
    if (!d.novo) return c.json({ ok: true, eventoId: d.evento.id, repetido: true }, 200)
    db.registra({
      workspaceId: r.workspaceId,
      tipo: 'rotina.gatilho',
      atorTipo: 'sistema',
      atorId: null,
      resumo: `Webhook triggered ${r.nome}`,
      dados: { rotinaId: r.id },
    })
    return c.json({ ok: true, eventoId: d.evento.id }, 202)
  })
}
