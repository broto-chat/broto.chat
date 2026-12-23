import { INICIADORES, INICIADORES_SEM_OLHAR, type IniciadorEvento, textoEmIngles } from '@broto/tipos'
import type { Context } from 'hono'
import { emJsonLines, enviaAuditoria, eventoExportado, periodoDaAuditoria } from '../auditoria-exporta'
import type { Contexto } from '../http/contexto'
import { trErro } from '../http/idioma'
import { ErroPedido, type Vars } from '../http/pedido'

export function rotas({ w, cfg, db, visao, eventoNoEscopo, exige, buscaAuditoria }: Contexto) {
  w.get('/audit', (c) => {
    exige(c, 'auditoria.ver')
    const q = (k: string) => c.req.query(k)
    const num = (k: string) => (q(k) ? Number(q(k)) || undefined : undefined)
    const limite = Math.min(2000, num('limite') ?? 300)
    const noEscopo = eventoNoEscopo(c)
    const ini = q('iniciador')
    let iniciadores: IniciadorEvento[] | undefined
    if (ini === 'unattended' || ini === 'sem_ninguem_olhando') iniciadores = [...INICIADORES_SEM_OLHAR]
    else if (ini) {
      const lista = ini.split(',').map((i) => textoEmIngles('events.initiator', i))
      if (!lista.every((i) => INICIADORES.includes(i as IniciadorEvento)))
        throw new ErroPedido(400, 'Invalid starter.')
      iniciadores = lista as IniciadorEvento[]
    }
    const lidos = db.eventos(c.get('workspace').id, visao(c).escopo === 'tudo' ? limite : limite * 4, {
      ...(num('desde') ? { desde: num('desde') } : {}),
      ...(num('ate') ? { ate: num('ate') } : {}),
      ...(q('ator') ? { atorId: q('ator') } : {}),
      ...(iniciadores ? { iniciadores } : {}),
    })
    return c.json(lidos.filter(noEscopo).slice(0, limite))
  })

  const LIMITE_EXPORTACAO = 100_000

  const eventosParaExportar = (c: Context<{ Variables: Vars }>) => {
    const f = periodoDaAuditoria(c.req.query('desde'), c.req.query('ate'))
    if (typeof f === 'string') throw new ErroPedido(400, f)
    const noEscopo = eventoNoEscopo(c)
    const lidos = db.eventos(c.get('workspace').id, LIMITE_EXPORTACAO, f)
    return {
      lista: lidos.filter(noEscopo).reverse().map(eventoExportado),
      cortado: lidos.length >= LIMITE_EXPORTACAO,
    }
  }

  const registraExportacao = (
    c: Context<{ Variables: Vars }>,
    destino: 'download' | 'webhook',
    total: number,
  ) =>
    db.registra({
      workspaceId: c.get('workspace').id,
      tipo: 'auditoria.exportada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Exported ${total} audit events (${destino})`,
      dados: { destino, total, desde: c.req.query('desde') ?? null, ate: c.req.query('ate') ?? null },
    })

  w.get('/audit/export', (c) => {
    exige(c, 'auditoria.ver')
    const { lista, cortado } = eventosParaExportar(c)
    registraExportacao(c, 'download', lista.length)
    return c.body(emJsonLines(lista), 200, {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'content-disposition': 'attachment; filename="auditoria.jsonl"',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
      ...(cortado ? { 'x-auditoria-cortada': 'true' } : {}),
    })
  })

  w.post('/audit/export/webhook', async (c) => {
    exige(c, 'auditoria.ver')
    if (!cfg.AUDITORIA_WEBHOOK_URL) throw new ErroPedido(400, 'No audit webhook configured.')
    const { lista, cortado } = eventosParaExportar(c)
    const r = await enviaAuditoria(cfg.AUDITORIA_WEBHOOK_URL, lista, buscaAuditoria)
    if (!r.ok) return c.json({ erro: trErro(c, r.erro), enviados: 0 }, 502)
    registraExportacao(c, 'webhook', lista.length)
    return c.json({ enviados: lista.length, cortado })
  })
}
