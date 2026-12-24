import { diskLevel } from '@broto/types/versions'
import { requestPerson } from '../auth'
import { readDisk } from '../health'
import type { RouteContext } from '../http/context'
import { RequestError } from '../http/request'

export function diskRoutes({ app, db, cfg }: RouteContext, read: typeof readDisk = readDisk) {
  app.get('/api/server/disk/free', (c) => {
    const p = requestPerson(c, db)
    if (!p) throw new RequestError(401, 'Sign in to your account.')
    const first = db.allWorkspaces().sort((a, b) => a.criadoEm - b.criadoEm)[0]
    if (!first || db.role(first.id, p.id) !== 'owner')
      throw new RequestError(403, "Only this server's owner can see the disk.")
    const d = read(cfg.DATA_DIR)
    if (!d) return c.json(null)
    return c.json({ ...d, nivel: diskLevel(d.livre, d.total) })
  })
}
