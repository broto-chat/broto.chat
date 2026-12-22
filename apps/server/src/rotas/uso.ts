import { custo, type Id, VERSAO_PRECOS } from '@broto/tipos'
import type { Contexto } from '../http/contexto'

export function rotas({ w, db, exige }: Contexto) {
  w.get('/usage', (c) => {
    exige(c, 'custos.ver')
    const dias = Math.min(90, Number(c.req.query('dias') ?? 7) || 7)
    return c.json(db.uso(c.get('workspace').id, Date.now() - dias * 86_400_000))
  })

  w.get('/usage/aggregate', (c) => {
    exige(c, 'custos.ver')
    const ws = c.get('workspace')
    const dias = Math.min(90, Number(c.req.query('dias') ?? 30) || 30)
    const linhas = db.usoAgregado(ws.id, Date.now() - dias * 86_400_000).map((l) => {
      let conta: { id: Id; apelido: string } | null = null
      if (l.contaId) {
        const x = db.contaIa(l.contaId)
        if (x && x.workspaceId === ws.id) {
          conta = { id: x.id, apelido: x.apelido }
        }
      }
      return {
        provedor: l.provedor,
        modelo: l.modelo,
        agenteId: l.agenteId,
        conta,
        execucoes: l.execucoes,
        entrada: l.entrada,
        saida: l.saida,
        custo:
          l.provedor && l.modelo ? custo(l.provedor, l.modelo, l.entrada, l.saida, ws.ajustes.precos) : null,
      }
    })
    return c.json({ versaoPrecos: VERSAO_PRECOS, dias, linhas })
  })

  w.get('/usage/daily', (c) => {
    exige(c, 'custos.ver')
    const dias = Math.min(90, Number(c.req.query('dias') ?? 30) || 30)
    return c.json(db.usoDiario(c.get('workspace').id, Date.now() - dias * 86_400_000))
  })
}
