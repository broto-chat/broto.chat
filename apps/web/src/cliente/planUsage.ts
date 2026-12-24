export type PeriodUsage = {
  execucoes: number
  entrada: number
  saida: number
  equivalente: number | null
}

export type PlanConnection =
  | { estado: 'sem_plano' }
  | {
      estado: 'conectado' | 'limite' | 'precisa_entrar' | 'desativado'
      conta: { id: string | null; apelido: string; plano: string }
      limiteAte: number | null
    }

export type PlanUsage = {
  conexao: PlanConnection
  hoje: PeriodUsage
  seteDias: PeriodUsage
  mes: PeriodUsage
  versaoPrecos: string
}

export interface UsageLine {
  conta: { id: string } | null
  execucoes: number
  entrada: number
  saida: number
}
