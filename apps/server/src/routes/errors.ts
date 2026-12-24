import { VERSION } from '@broto/config'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { Limitador, recusaComEspera } from '../limite'

export function errorsRoutes({ w, log, erros }: RouteContext) {
  const byErrorAccount = new Limitador(30, 60_000)
  w.post('/errors', async (c) => {
    const p = c.get('pessoa')
    const wait = byErrorAccount.espera(p.id)
    if (wait) return recusaComEspera(c, wait)
    byErrorAccount.falhou(p.id)
    const b = await body(
      c,
      z.object({
        tipo: z.string().max(200).optional(),
        mensagem: z.string().max(2000),
        pilha: z.string().max(8000).optional(),
        onde: z.string().max(300).optional(),
      }),
    )
    const r = erros.registra('web', b, b.onde, c.get('workspace').id)
    log.warn('app error', { origem: r.origem, tipo: r.tipo, mensagem: r.mensagem, onde: r.onde })
    return c.json({ ok: true })
  })

  w.get('/errors/report', (c) => {
    if (c.get('cargo') !== 'owner')
      throw new RequestError(403, 'Only an owner can download the error report.')
    c.header('content-disposition', 'attachment; filename="broto-relatorio-de-erros.json"')
    return c.json(erros.relatorio(VERSION, c.get('workspace').id))
  })
}
