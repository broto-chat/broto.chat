import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Context } from 'hono'
import { z } from 'zod'
import { pessoaDoPedido } from '../auth'
import { apagaCopiasAntigas, nomeDaCopia, ocupacao, pastaDasCopias } from '../copiasDoServidor'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { registraCopia } from '../saude'

export function rotas({ app, cfg, db, log, disco, atualizador }: RouteContext) {
  const exigeDonoDoServidor = (c: Context) => {
    const p = pessoaDoPedido(c, db)
    if (!p) throw new RequestError(401, 'Sign in to your account.')
    const primeiro = db.allWorkspaces().sort((a, b) => a.criadoEm - b.criadoEm)[0]
    if (!primeiro || db.role(primeiro.id, p.id) !== 'owner')
      throw new RequestError(403, "Only this server's owner can update it.")
    return p
  }
  app.get('/api/server/update', (c) => {
    exigeDonoDoServidor(c)
    return c.json(atualizador.estado())
  })
  app.post('/api/server/update/check', async (c) => {
    exigeDonoDoServidor(c)
    return c.json(await atualizador.procura())
  })
  app.patch('/api/server/update', async (c) => {
    exigeDonoDoServidor(c)
    const b = await body(c, z.object({ automatica: z.boolean() }))
    return c.json(atualizador.mudaAutomatica(b.automatica))
  })
  app.post('/api/server/backup', (c) => {
    exigeDonoDoServidor(c)
    const pasta = pastaDasCopias(cfg.DATA_DIR)
    mkdirSync(pasta, { recursive: true, mode: 0o700 })
    const destino = join(pasta, nomeDaCopia())
    db.copy(destino)
    registraCopia(db, destino)
    return c.json({ destino })
  })
  app.get('/api/server/disk', (c) => {
    exigeDonoDoServidor(c)
    return c.json({ ...ocupacao(cfg.DATA_DIR), disco: disco?.(cfg.DATA_DIR) ?? null })
  })
  app.post('/api/server/disk/old-backups', (c) => {
    exigeDonoDoServidor(c)
    return c.json(apagaCopiasAntigas(pastaDasCopias(cfg.DATA_DIR), 2))
  })
  app.post('/api/server/update/apply', (c) => {
    const p = exigeDonoDoServidor(c)
    try {
      const e = atualizador.pede()
      log.info('server update requested', { pessoaId: p.id, versao: e.nova?.versao })
      return c.json(e)
    } catch (e) {
      throw RequestError.from(409, e)
    }
  })
}
