import type { PeriodUsage, PlanConnection, PlanUsage } from '../../../cliente/planUsage'

export type { PeriodUsage as UsoDoPeriodo, PlanConnection as ConexaoDoPlano, PlanUsage as UsoDoPlano }

export type VisaoDoPlano = 'vazio' | 'conectado' | 'limite' | 'erro'

export const visaoDoPlano = (c: PlanConnection): VisaoDoPlano =>
  c.estado === 'sem_plano'
    ? 'vazio'
    : c.estado === 'precisa_entrar' || c.estado === 'desativado'
      ? 'erro'
      : c.estado

export const totalDeTokens = (p: PeriodUsage) => p.entrada + p.saida

export function horaDeVolta(limiteAte: number | null, agora = Date.now()): string | null {
  if (limiteAte === null || limiteAte <= agora) return null
  const d = new Date(limiteAte)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function maiorPeriodo(u: PlanUsage): number {
  return Math.max(1, totalDeTokens(u.hoje), totalDeTokens(u.seteDias), totalDeTokens(u.mes))
}
