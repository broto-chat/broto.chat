import { type EventLauncher, englishText, LAUNCHERS, LAUNCHERS_WITHOUT_LOOK } from '@broto/types'
import type { Context } from 'hono'
import { auditPeriod, exportedEvent, inJsonLines, sendAudit } from '../audit-export'
import { eventsInLanguage } from '../auditLanguage'
import type { RouteContext } from '../http/context'
import { requestLanguage, trError } from '../http/language'
import { RequestError, type Vars } from '../http/request'

export function auditRoutes({ w, cfg, db, visao, eventoNoEscopo, exige, buscaAuditoria }: RouteContext) {
  w.get('/audit', (c) => {
    exige(c, 'auditoria.ver')
    const q = (k: string) => c.req.query(k)
    const num = (k: string) => (q(k) ? Number(q(k)) || undefined : undefined)
    const limit = Math.min(2000, num('limite') ?? 300)
    const inScope = eventoNoEscopo(c)
    const ini = q('iniciador')
    let launchers: EventLauncher[] | undefined
    if (ini === 'unattended' || ini === 'sem_ninguem_olhando') launchers = [...LAUNCHERS_WITHOUT_LOOK]
    else if (ini) {
      const list = ini.split(',').map((i) => englishText('events.initiator', i))
      if (!list.every((i) => LAUNCHERS.includes(i as EventLauncher)))
        throw new RequestError(400, 'Invalid starter.')
      launchers = list as EventLauncher[]
    }
    const read = db.events(c.get('workspace').id, visao(c).escopo === 'tudo' ? limit : limit * 4, {
      ...(num('desde') ? { desde: num('desde') } : {}),
      ...(num('ate') ? { ate: num('ate') } : {}),
      ...(q('ator') ? { atorId: q('ator') } : {}),
      ...(launchers ? { iniciadores: launchers } : {}),
    })
    return c.json(eventsInLanguage(requestLanguage(c), read.filter(inScope).slice(0, limit)))
  })

  const EXPORT_LIMIT = 100_000

  const eventsForExport = (c: Context<{ Variables: Vars }>) => {
    const f = auditPeriod(c.req.query('desde'), c.req.query('ate'))
    if (typeof f === 'string') throw new RequestError(400, f)
    const inScope = eventoNoEscopo(c)
    const read = db.events(c.get('workspace').id, EXPORT_LIMIT, f)
    return {
      lista: read.filter(inScope).reverse().map(exportedEvent),
      cortado: read.length >= EXPORT_LIMIT,
    }
  }

  const registerExport = (
    c: Context<{ Variables: Vars }>,
    destination: 'download' | 'webhook',
    total: number,
  ) =>
    db.register({
      workspaceId: c.get('workspace').id,
      tipo: 'auditoria.exportada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Exported ${total} audit events (${destination})`,
      dados: {
        destino: destination,
        total,
        desde: c.req.query('desde') ?? null,
        ate: c.req.query('ate') ?? null,
      },
    })

  w.get('/audit/export', (c) => {
    exige(c, 'auditoria.ver')
    const { lista, cortado } = eventsForExport(c)
    registerExport(c, 'download', lista.length)
    return c.body(inJsonLines(lista), 200, {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'content-disposition': 'attachment; filename="auditoria.jsonl"',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
      ...(cortado ? { 'x-auditoria-cortada': 'true' } : {}),
    })
  })

  w.post('/audit/export/webhook', async (c) => {
    exige(c, 'auditoria.ver')
    if (!cfg.AUDITORIA_WEBHOOK_URL) throw new RequestError(400, 'No audit webhook configured.')
    const { lista, cortado } = eventsForExport(c)
    const r = await sendAudit(cfg.AUDITORIA_WEBHOOK_URL, lista, buscaAuditoria)
    if (!r.ok) return c.json({ erro: trError(c, r.erro), enviados: 0 }, 502)
    registerExport(c, 'webhook', lista.length)
    return c.json({ enviados: lista.length, cortado })
  })
}
