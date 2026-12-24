import type { RouteContext } from '../http/context'
import { RequestError } from '../http/request'

export function rotas({ app, db, motor }: RouteContext) {
  app.post('/api/trigger/:token', async (c) => {
    const r = db.routineByToken(c.req.param('token'))
    if (!r?.ativa) throw new RequestError(404, 'Trigger not found.')
    const texto = (await c.req.text().catch(() => '')).slice(0, 8000)
    const entrega =
      c.req.header('idempotency-key') ??
      c.req.header('x-idempotency-key') ??
      c.req.header('x-github-delivery') ??
      c.req.header('x-event-id') ??
      c.req.header('webhook-id') ??
      null
    const d = motor.fireRoutine(r, texto, entrega ? entrega.slice(0, 200) : null, true)
    if (!d) throw new RequestError(404, "This routine's agent no longer exists.")
    if (!d.novo) return c.json({ ok: true, eventoId: d.evento.id, repetido: true }, 200)
    db.register({
      workspaceId: r.workspaceId,
      tipo: 'rotina.gatilho',
      atorTipo: 'system',
      atorId: null,
      resumo: `Webhook triggered ${r.nome}`,
      dados: { rotinaId: r.id },
    })
    return c.json({ ok: true, eventoId: d.evento.id }, 202)
  })
}
