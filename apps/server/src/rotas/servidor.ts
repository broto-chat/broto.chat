import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Context } from 'hono'
import { z } from 'zod'
import { pessoaDoPedido } from '../auth'
import { apagaCopiasAntigas, nomeDaCopia, ocupacao, pastaDasCopias } from '../copiasDoServidor'
import type { Contexto } from '../http/contexto'
import { corpo, ErroPedido } from '../http/pedido'
import { registraCopia } from '../saude'

export function rotas({ app, cfg, db, log, disco, atualizador }: Contexto) {
  const exigeDonoDoServidor = (c: Context) => {
    const p = pessoaDoPedido(c, db)
    if (!p) throw new ErroPedido(401, 'Sign in to your account.')
    const primeiro = db.todosWorkspaces().sort((a, b) => a.criadoEm - b.criadoEm)[0]
    if (!primeiro || db.cargo(primeiro.id, p.id) !== 'dono')
      throw new ErroPedido(403, "Only this server's owner can update it.")
    return p
  }
  app.get('/api/servidor/atualizacao', (c) => {
    exigeDonoDoServidor(c)
    return c.json(atualizador.estado())
  })
  app.post('/api/servidor/atualizacao/procurar', async (c) => {
    exigeDonoDoServidor(c)
    return c.json(await atualizador.procura())
  })
  app.patch('/api/servidor/atualizacao', async (c) => {
    exigeDonoDoServidor(c)
    const b = await corpo(c, z.object({ automatica: z.boolean() }))
    return c.json(atualizador.mudaAutomatica(b.automatica))
  })
  app.post('/api/servidor/copia', (c) => {
    exigeDonoDoServidor(c)
    const pasta = pastaDasCopias(cfg.DATA_DIR)
    mkdirSync(pasta, { recursive: true, mode: 0o700 })
    const destino = join(pasta, nomeDaCopia())
    db.copia(destino)
    registraCopia(db, destino)
    return c.json({ destino })
  })
  app.get('/api/servidor/disco', (c) => {
    exigeDonoDoServidor(c)
    return c.json({ ...ocupacao(cfg.DATA_DIR), disco: disco?.(cfg.DATA_DIR) ?? null })
  })
  app.post('/api/servidor/disco/copias-antigas', (c) => {
    exigeDonoDoServidor(c)
    return c.json(apagaCopiasAntigas(pastaDasCopias(cfg.DATA_DIR), 2))
  })
  app.post('/api/servidor/atualizacao/aplicar', (c) => {
    const p = exigeDonoDoServidor(c)
    try {
      const e = atualizador.pede()
      log.info('atualização do servidor pedida', { pessoaId: p.id, versao: e.nova?.versao })
      return c.json(e)
    } catch (e) {
      throw new ErroPedido(409, (e as Error).message)
    }
  })
}
