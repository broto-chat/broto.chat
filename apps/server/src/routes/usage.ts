import { cost, type Id, PRICE_VERSION } from '@broto/types'
import type { RouteContext } from '../http/context'
import { type PlanUsage, periodSum, planAccount, planConnection } from '../planUsage'

export function usageRoutes({ w, db, exige, loginsClaude }: RouteContext) {
  w.get('/usage', (c) => {
    exige(c, 'custos.ver')
    const days = Math.min(90, Number(c.req.query('dias') ?? 7) || 7)
    return c.json(db.usage(c.get('workspace').id, Date.now() - days * 86_400_000))
  })

  w.get('/usage/aggregate', (c) => {
    exige(c, 'custos.ver')
    const ws = c.get('workspace')
    const days = Math.min(90, Number(c.req.query('dias') ?? 30) || 30)
    const lines = db.aggregateUsage(ws.id, Date.now() - days * 86_400_000).map((l) => {
      let account: { id: Id; apelido: string } | null = null
      if (l.contaId) {
        const x = db.aiAccount(l.contaId)
        if (x && x.workspaceId === ws.id) {
          account = { id: x.id, apelido: x.apelido }
        }
      }
      return {
        provedor: l.provedor,
        modelo: l.modelo,
        agenteId: l.agenteId,
        conta: account,
        execucoes: l.execucoes,
        entrada: l.entrada,
        saida: l.saida,
        custo:
          l.provedor && l.modelo ? cost(l.provedor, l.modelo, l.entrada, l.saida, ws.ajustes.precos) : null,
      }
    })
    return c.json({ versaoPrecos: PRICE_VERSION, dias: days, linhas: lines })
  })

  w.get('/usage/daily', (c) => {
    exige(c, 'custos.ver')
    const days = Math.min(90, Number(c.req.query('dias') ?? 30) || 30)
    return c.json(db.dailyUsage(c.get('workspace').id, Date.now() - days * 86_400_000))
  })

  w.get('/usage/plan', async (c) => {
    exige(c, 'custos.ver')
    const ws = c.get('workspace')
    const accounts = db.aiAccounts(ws.id)
    const account = planAccount(accounts)
    const server = db.serverOwnersWorkspace(ws.id) ? await loginsClaude.serverStatus() : undefined
    const ids = new Set(accounts.filter((x) => x.provedor === 'claude-code').map((x) => x.id))
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const month = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
    const sevenDays = Date.now() - 7 * 86_400_000
    const price = (p: Parameters<typeof cost>[0], m: string, e: number, s: number) =>
      cost(p, m, e, s, ws.ajustes.precos)
    const period = (since: number) => periodSum(db.aggregateUsage(ws.id, since), ids, price, server?.logado)
    const body: PlanUsage & { versaoPrecos: string } = {
      conexao: planConnection(account, server),
      hoje: period(today),
      seteDias: period(sevenDays),
      mes: period(month),
      versaoPrecos: PRICE_VERSION,
    }
    return c.json(body)
  })
}
