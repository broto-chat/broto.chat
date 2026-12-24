import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Context } from 'hono'
import { z } from 'zod'
import { registerCopy } from '../health'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { requireServerOwner } from '../http/serverOwner'
import { copyFolder, copyName, deleteOldCopies, occupancy } from '../serverCopies'

export function serverRoutes({ app, cfg, db, log, disco, atualizador }: RouteContext) {
  const owner = (c: Context) => requireServerOwner(c, db, "Only this server's owner can update it.")
  app.get('/api/server/update', (c) => {
    owner(c)
    return c.json(atualizador.state())
  })
  app.post('/api/server/update/check', async (c) => {
    owner(c)
    return c.json(await atualizador.lookup())
  })
  app.patch('/api/server/update', async (c) => {
    owner(c)
    const b = await body(c, z.object({ automatica: z.boolean() }))
    return c.json(atualizador.changeAutomatic(b.automatica))
  })
  app.post('/api/server/backup', (c) => {
    owner(c)
    const folder = copyFolder(cfg.DATA_DIR)
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    const destination = join(folder, copyName())
    db.copy(destination)
    registerCopy(db, destination)
    return c.json({ destino: destination })
  })
  app.get('/api/server/disk', (c) => {
    owner(c)
    return c.json({ ...occupancy(cfg.DATA_DIR), disco: disco?.(cfg.DATA_DIR) ?? null })
  })
  app.post('/api/server/disk/old-backups', (c) => {
    owner(c)
    return c.json(deleteOldCopies(copyFolder(cfg.DATA_DIR), 2))
  })
  app.post('/api/server/update/apply', (c) => {
    const p = owner(c)
    try {
      const e = atualizador.request()
      log.info('server update requested', { pessoaId: p.id, versao: e.nova?.versao })
      return c.json(e)
    } catch (e) {
      throw RequestError.from(409, e)
    }
  })
}
