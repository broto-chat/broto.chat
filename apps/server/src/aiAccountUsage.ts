import type { Db } from '@broto/db'
import type { AccountWindowKind, AiAccountUsage, AiAccountWindowUsage, Id } from '@broto/types'

const SPAN: Record<AccountWindowKind, number> = { janela5h: 5 * 3_600_000, semana: 7 * 86_400_000 }

export function aiAccountUsage(db: Db, ws: Id, now = Date.now()): AiAccountUsage[] {
  const measured = {
    janela5h: db.aggregateUsage(ws, now - SPAN.janela5h),
    semana: db.aggregateUsage(ws, now - SPAN.semana),
  }
  const agents = db.agents(ws)
  return db.aiAccounts(ws).map((account) => {
    const reported = db.aiAccountWindows(account.id)
    const window = (kind: AccountWindowKind): AiAccountWindowUsage => {
      const found = reported.find((w) => w.tipo === kind)
      const current = found && (found.voltaEm === null || found.voltaEm > now) ? found : undefined
      const total = { execucoes: 0, entrada: 0, saida: 0 }
      for (const l of measured[kind]) {
        if (l.contaId !== account.id) continue
        total.execucoes += l.execucoes
        total.entrada += l.entrada
        total.saida += l.saida
      }
      return { ...total, percentual: current?.percentual ?? null, voltaEm: current?.voltaEm ?? null }
    }
    const users = new Set(measured.semana.filter((l) => l.contaId === account.id).map((l) => l.agenteId))
    for (const a of agents) if (a.contaIaId === account.id) users.add(a.id)
    return {
      contaId: account.id,
      janela5h: window('janela5h'),
      semana: window('semana'),
      agentes: agents.filter((a) => users.has(a.id)).map((a) => a.id),
    }
  })
}
