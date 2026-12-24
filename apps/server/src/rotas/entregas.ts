import { readFile } from 'node:fs/promises'
import { dentro, pastaDoAgente } from '@broto/engine'
import type { Context } from 'hono'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { fileHeaders } from '../http/file'
import { body, ofWs, RequestError, type Vars } from '../http/request'

export function rotas({ w, cfg, db, avisa, entregasPara }: RouteContext) {
  w.get('/deliveries', (c) => c.json(db.deliveries(c.get('workspace').id, 100).filter(entregasPara(c))))

  const entregaDoPedido = (c: Context<{ Variables: Vars }>) => {
    const e = ofWs(db.delivery(c.req.param('id') ?? ''), c.get('workspace'))
    if (!entregasPara(c)(e)) throw new RequestError(404, 'Not found.')
    return e
  }

  w.post('/deliveries/:id/pin', async (c) => {
    const ws = c.get('workspace')
    const e = entregaDoPedido(c)
    const b = await body(c, z.object({ fixada: z.boolean() }))
    const nova = db.pinDelivery(e.id, b.fixada)
    if (nova) avisa(ws.id, { tipo: 'entrega', entrega: nova })
    return c.json(nova)
  })

  w.get('/deliveries/:id/file', async (c) => {
    const e = entregaDoPedido(c)
    const alvo = dentro(pastaDoAgente(cfg.DATA_DIR, e.agenteId), e.caminho)
    const conteudo = await readFile(alvo).catch(() => null)
    if (!conteudo) throw new RequestError(404, "The file is no longer on the agent's computer.")
    return new Response(conteudo, { headers: fileHeaders(e.caminho, conteudo, e.titulo) })
  })
}
