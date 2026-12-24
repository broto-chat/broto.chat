import { readFile } from 'node:fs/promises'
import { dentro, pastaDoAgente } from '@broto/engine'
import type { Context } from 'hono'
import { z } from 'zod'
import { cabecalhosDeArquivo } from '../http/arquivo'
import type { Contexto } from '../http/contexto'
import { corpo, doWs, ErroPedido, type Vars } from '../http/pedido'

export function rotas({ w, cfg, db, avisa, entregasPara }: Contexto) {
  w.get('/deliveries', (c) => c.json(db.deliveries(c.get('workspace').id, 100).filter(entregasPara(c))))

  const entregaDoPedido = (c: Context<{ Variables: Vars }>) => {
    const e = doWs(db.delivery(c.req.param('id') ?? ''), c.get('workspace'))
    if (!entregasPara(c)(e)) throw new ErroPedido(404, 'Not found.')
    return e
  }

  w.post('/deliveries/:id/pin', async (c) => {
    const ws = c.get('workspace')
    const e = entregaDoPedido(c)
    const b = await corpo(c, z.object({ fixada: z.boolean() }))
    const nova = db.pinDelivery(e.id, b.fixada)
    if (nova) avisa(ws.id, { tipo: 'entrega', entrega: nova })
    return c.json(nova)
  })

  w.get('/deliveries/:id/file', async (c) => {
    const e = entregaDoPedido(c)
    const alvo = dentro(pastaDoAgente(cfg.DATA_DIR, e.agenteId), e.caminho)
    const conteudo = await readFile(alvo).catch(() => null)
    if (!conteudo) throw new ErroPedido(404, "The file is no longer on the agent's computer.")
    return new Response(conteudo, { headers: cabecalhosDeArquivo(e.caminho, conteudo, e.titulo) })
  })
}
