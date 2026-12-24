import { readFile } from 'node:fs/promises'
import { dentro, pastaDoAgente } from '@broto/engine'
import type { Context } from 'hono'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { fileHeaders } from '../http/file'
import { body, ofWs, RequestError, type Vars } from '../http/request'

export function deliveriesRoutes({ w, cfg, db, avisa, entregasPara }: RouteContext) {
  w.get('/deliveries', (c) => c.json(db.deliveries(c.get('workspace').id, 100).filter(entregasPara(c))))

  const requestDelivery = (c: Context<{ Variables: Vars }>) => {
    const e = ofWs(db.delivery(c.req.param('id') ?? ''), c.get('workspace'))
    if (!entregasPara(c)(e)) throw new RequestError(404, 'Not found.')
    return e
  }

  w.post('/deliveries/:id/pin', async (c) => {
    const ws = c.get('workspace')
    const e = requestDelivery(c)
    const b = await body(c, z.object({ fixada: z.boolean() }))
    const fresh = db.pinDelivery(e.id, b.fixada)
    if (fresh) avisa(ws.id, { tipo: 'entrega', entrega: fresh })
    return c.json(fresh)
  })

  w.get('/deliveries/:id/file', async (c) => {
    const e = requestDelivery(c)
    const target = dentro(pastaDoAgente(cfg.DATA_DIR, e.agenteId), e.caminho)
    const content = await readFile(target).catch(() => null)
    if (!content) throw new RequestError(404, "The file is no longer on the agent's computer.")
    return new Response(content, { headers: fileHeaders(e.caminho, content, e.titulo) })
  })
}
