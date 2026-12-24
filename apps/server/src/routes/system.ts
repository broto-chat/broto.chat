import { isAbsolute } from 'node:path'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { registraCopia } from '../saude'

export function systemRoutes({ app, db, doApp }: RouteContext) {
  app.get('/api/system/state', (c) => {
    doApp(c)
    return c.json({ trabalhando: db.working() })
  })
  app.post('/api/system/backup', async (c) => {
    doApp(c)
    const b = await body(c, z.object({ destino: z.string().min(1).max(1000) }))
    if (!isAbsolute(b.destino) || !b.destino.endsWith('.db'))
      throw new RequestError(400, 'Invalid destination.')
    db.copy(b.destino)
    registraCopia(db, b.destino)
    return c.json({ ok: true })
  })
}
