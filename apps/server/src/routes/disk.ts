import { diskLevel } from '@broto/types/versions'
import { readDisk } from '../health'
import type { RouteContext } from '../http/context'
import { requireServerOwner } from '../http/serverOwner'

export function diskRoutes({ app, db, cfg }: RouteContext, read: typeof readDisk = readDisk) {
  app.get('/api/server/disk/free', (c) => {
    requireServerOwner(c, db, "Only this server's owner can see the disk.")
    const d = read(cfg.DATA_DIR)
    if (!d) return c.json(null)
    return c.json({ ...d, nivel: diskLevel(d.livre, d.total) })
  })
}
