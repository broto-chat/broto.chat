import type { PeriodUsage, PlanConnection, PlanUsage } from '../../../cliente/planUsage'

export type { PeriodUsage as UsoDoPeriodo, PlanConnection as ConexaoDoPlano, PlanUsage as UsoDoPlano }

export type PlanView = 'vazio' | 'conectado' | 'limite' | 'erro'

export const planView = (c: PlanConnection): PlanView =>
  c.estado === 'sem_plano'
    ? 'vazio'
    : c.estado === 'precisa_entrar' || c.estado === 'desativado'
      ? 'erro'
      : c.estado

export const tokensTotal = (p: PeriodUsage) => p.entrada + p.saida

export function rollbackHour(limitUntil: number | null, now = Date.now()): string | null {
  if (limitUntil === null || limitUntil <= now) return null
  const d = new Date(limitUntil)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function largestPeriod(u: PlanUsage): number {
  return Math.max(1, tokensTotal(u.hoje), tokensTotal(u.seteDias), tokensTotal(u.mes))
}
