import { VERSION } from '@broto/config'
import { z } from 'zod'
import { workspaceHealth } from '../health'
import type { RouteContext } from '../http/context'
import { requestLanguage } from '../http/language'
import { body, RequestError } from '../http/request'
import { ownsServer } from '../http/serverOwner'
import { Limitador, rejectWithWait } from '../limit'
import { safePath, withoutPersonalData } from '../observability'
import { reportConfig } from '../reportConfig'

export function errorsRoutes({ w, log, erros, db, cfg, disco }: RouteContext) {
  const byErrorAccount = new Limitador(30, 60_000)
  w.post('/errors', async (c) => {
    const p = c.get('pessoa')
    const wait = byErrorAccount.wait(p.id)
    if (wait) return rejectWithWait(c, wait)
    byErrorAccount.failed(p.id)
    const b = await body(
      c,
      z.object({
        tipo: z.string().max(200).optional(),
        mensagem: z.string().max(2000),
        pilha: z.string().max(8000).optional(),
        onde: z.string().max(300).optional(),
      }),
    )
    const r = erros.register('web', b, b.onde && safePath(b.onde), c.get('workspace').id)
    log.warn('app error', { origem: r.origem, tipo: r.tipo, mensagem: r.mensagem, onde: r.onde })
    return c.json({ ok: true })
  })

  w.get('/errors/report', (c) => {
    if (c.get('cargo') !== 'owner')
      throw new RequestError(403, 'Only an owner can download the error report.')
    c.header('content-disposition', 'attachment; filename="broto-relatorio-de-erros.json"')
    const ws = c.get('workspace')
    const health = workspaceHealth(db, cfg, disco, ws, requestLanguage(c))
    return c.json({
      ...erros.report(VERSION, ws.id),
      saude: {
        ...health,
        linhas: health.linhas.map((l) => ({
          ...l,
          titulo: withoutPersonalData(l.titulo),
          detalhe: withoutPersonalData(l.detalhe),
        })),
      },
      ...(ownsServer(db, c.get('pessoa').id) ? { configuracao: reportConfig(cfg) } : {}),
    })
  })
}
