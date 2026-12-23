import { VERSAO } from '@broto/config'
import { configSemSegredo } from '@broto/tipos'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { idiomaDoPedido } from '../http/idioma'
import { corpo, ErroPedido } from '../http/pedido'
import { Limitador, recusaComEspera } from '../limite'
import { saudeDoWorkspace } from '../saude'

export function rotas({ w, log, erros, db, cfg, disco }: Contexto) {
  const porContaErros = new Limitador(30, 60_000)
  w.post('/errors', async (c) => {
    const p = c.get('pessoa')
    const espera = porContaErros.espera(p.id)
    if (espera) return recusaComEspera(c, espera)
    porContaErros.falhou(p.id)
    const b = await corpo(
      c,
      z.object({
        tipo: z.string().max(200).optional(),
        mensagem: z.string().max(2000),
        pilha: z.string().max(8000).optional(),
        onde: z.string().max(300).optional(),
      }),
    )
    const r = erros.registra('web', b, b.onde, c.get('workspace').id)
    log.warn('app error', { origem: r.origem, tipo: r.tipo, mensagem: r.mensagem, onde: r.onde })
    return c.json({ ok: true })
  })

  w.get('/errors/report', (c) => {
    if (c.get('cargo') !== 'dono') throw new ErroPedido(403, 'Only an owner can download the error report.')
    c.header('content-disposition', 'attachment; filename="broto-relatorio-de-erros.json"')
    const ws = c.get('workspace')
    return c.json({
      ...erros.relatorio(VERSAO, ws.id),
      saude: saudeDoWorkspace(db, cfg, disco, ws, idiomaDoPedido(c)),
      configuracao: configSemSegredo(cfg),
    })
  })
}
