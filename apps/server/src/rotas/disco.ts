import { diskLevel } from '@broto/types/versions'
import { pessoaDoPedido } from '../auth'
import type { RouteContext } from '../http/context'
import { RequestError } from '../http/request'
import { lerDisco } from '../saude'

export function rotas({ app, db, cfg }: RouteContext, le: typeof lerDisco = lerDisco) {
  app.get('/api/server/disk/free', (c) => {
    const p = pessoaDoPedido(c, db)
    if (!p) throw new RequestError(401, 'Sign in to your account.')
    const primeiro = db.allWorkspaces().sort((a, b) => a.criadoEm - b.criadoEm)[0]
    if (!primeiro || db.role(primeiro.id, p.id) !== 'owner')
      throw new RequestError(403, "Only this server's owner can see the disk.")
    const d = le(cfg.DATA_DIR)
    if (!d) return c.json(null)
    return c.json({ ...d, nivel: diskLevel(d.livre, d.total) })
  })
}
