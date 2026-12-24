import { cost, type Id, PRICE_VERSION } from '@broto/types'
import type { RouteContext } from '../http/context'
import { conexaoDoPlano, contaDoPlano, somaPeriodo, type UsoDoPlano } from '../usoPlano'

export function rotas({ w, db, exige }: RouteContext) {
  w.get('/usage', (c) => {
    exige(c, 'custos.ver')
    const dias = Math.min(90, Number(c.req.query('dias') ?? 7) || 7)
    return c.json(db.usage(c.get('workspace').id, Date.now() - dias * 86_400_000))
  })

  w.get('/usage/aggregate', (c) => {
    exige(c, 'custos.ver')
    const ws = c.get('workspace')
    const dias = Math.min(90, Number(c.req.query('dias') ?? 30) || 30)
    const linhas = db.aggregateUsage(ws.id, Date.now() - dias * 86_400_000).map((l) => {
      let conta: { id: Id; apelido: string } | null = null
      if (l.contaId) {
        const x = db.aiAccount(l.contaId)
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
          l.provedor && l.modelo ? cost(l.provedor, l.modelo, l.entrada, l.saida, ws.ajustes.precos) : null,
      }
    })
    return c.json({ versaoPrecos: PRICE_VERSION, dias, linhas })
  })

  w.get('/usage/daily', (c) => {
    exige(c, 'custos.ver')
    const dias = Math.min(90, Number(c.req.query('dias') ?? 30) || 30)
    return c.json(db.dailyUsage(c.get('workspace').id, Date.now() - dias * 86_400_000))
  })

  w.get('/usage/plan', (c) => {
    exige(c, 'custos.ver')
    const ws = c.get('workspace')
    const contas = db.aiAccounts(ws.id)
    const conta = contaDoPlano(contas)
    const ids = new Set(contas.filter((x) => x.provedor === 'claude-code').map((x) => x.id))
    const agora = new Date()
    const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime()
    const mes = new Date(agora.getFullYear(), agora.getMonth(), 1).getTime()
    const seteDias = Date.now() - 7 * 86_400_000
    const preco = (p: Parameters<typeof cost>[0], m: string, e: number, s: number) =>
      cost(p, m, e, s, ws.ajustes.precos)
    const periodo = (desde: number) => somaPeriodo(db.aggregateUsage(ws.id, desde), ids, preco)
    const corpo: UsoDoPlano & { versaoPrecos: string } = {
      conexao: conexaoDoPlano(conta),
      hoje: periodo(hoje),
      seteDias: periodo(seteDias),
      mes: periodo(mes),
      versaoPrecos: PRICE_VERSION,
    }
    return c.json(corpo)
  })
}
