import type { Context } from 'hono'
import { hashDoToken } from '../auth'
import type { Contexto } from '../http/contexto'
import { ErroPedido } from '../http/pedido'

export function rotas({ app, db, motor }: Contexto) {
  const chamaGancho = async (c: Context) => {
    const v = db.vigiaDoToken(hashDoToken(c.req.param('token') ?? ''))
    if (v?.tipo !== 'gancho' || v.estado !== 'ativa' || v.expiraEm <= Date.now())
      throw new ErroPedido(404, 'Link not found or expired.')
    const corpo =
      c.req.method === 'GET' ? new URL(c.req.url).search.slice(1) : await c.req.text().catch(() => '')
    const entrega =
      c.req.header('idempotency-key') ??
      c.req.header('x-github-delivery') ??
      c.req.header('x-event-id') ??
      c.req.header('webhook-id') ??
      null
    if (!motor.chamaGancho(v, corpo.slice(0, 16_000), entrega ? entrega.slice(0, 200) : null))
      throw new ErroPedido(404, 'Link not found or expired.')
    db.registra({
      workspaceId: v.workspaceId,
      tipo: 'vigia.gancho',
      atorTipo: 'sistema',
      atorId: null,
      resumo: 'Chamaram um link de retorno',
      dados: { vigiaId: v.id, agenteId: v.agenteId },
    })
    return c.json({ ok: true }, 202)
  }
  app.post('/api/gancho/:token', chamaGancho)
  app.get('/api/gancho/:token', chamaGancho)
}
