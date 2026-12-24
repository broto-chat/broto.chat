import type { Context } from 'hono'
import { hashDoToken } from '../auth'
import type { RouteContext } from '../http/context'
import { RequestError } from '../http/request'

export function hookRoutes({ app, db, motor }: RouteContext) {
  const callHook = async (c: Context) => {
    const v = db.tokenWatcher(hashDoToken(c.req.param('token') ?? ''))
    if (v?.tipo !== 'hook' || v.estado !== 'active' || v.expiraEm <= Date.now())
      throw new RequestError(404, 'Link not found or expired.')
    const body =
      c.req.method === 'GET' ? new URL(c.req.url).search.slice(1) : await c.req.text().catch(() => '')
    const delivery =
      c.req.header('idempotency-key') ??
      c.req.header('x-github-delivery') ??
      c.req.header('x-event-id') ??
      c.req.header('webhook-id') ??
      null
    if (!motor.callHook(v, body.slice(0, 16_000), delivery ? delivery.slice(0, 200) : null))
      throw new RequestError(404, 'Link not found or expired.')
    db.register({
      workspaceId: v.workspaceId,
      tipo: 'vigia.gancho',
      atorTipo: 'system',
      atorId: null,
      resumo: 'A callback link was called',
      dados: { vigiaId: v.id, agenteId: v.agenteId },
    })
    return c.json({ ok: true }, 202)
  }
  app.post('/api/hook/:token', callHook)
  app.get('/api/hook/:token', callHook)
}
