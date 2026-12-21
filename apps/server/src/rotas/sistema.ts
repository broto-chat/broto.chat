import { isAbsolute } from 'node:path'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { corpo, ErroPedido } from '../http/pedido'
import { registraCopia } from '../saude'

export function rotas({ app, db, doApp }: Contexto) {
  app.get('/api/sistema/estado', (c) => {
    doApp(c)
    return c.json({ trabalhando: db.trabalhando() })
  })
  app.post('/api/sistema/copia', async (c) => {
    doApp(c)
    const b = await corpo(c, z.object({ destino: z.string().min(1).max(1000) }))
    if (!isAbsolute(b.destino) || !b.destino.endsWith('.db'))
      throw new ErroPedido(400, 'Invalid destination.')
    db.copia(b.destino)
    registraCopia(db, b.destino)
    return c.json({ ok: true })
  })
}
