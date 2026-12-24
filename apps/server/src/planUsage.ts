import type { AiAccount, Id, Provider } from '@broto/types'
import type { StatusClaude } from './loginClaude'

export interface UsageLine {
  provedor: Provider | null
  modelo: string | null
  contaId: Id | null
  execucoes: number
  entrada: number
  saida: number
}

export interface PeriodUsage {
  execucoes: number
  entrada: number
  saida: number
  equivalente: number | null
}

export type PlanConnection =
  | { estado: 'sem_plano' }
  | {
      estado: 'conectado' | 'limite' | 'precisa_entrar' | 'desativado'
      /** `id` null: o login do Claude Code do próprio servidor, sem conta cadastrada. */
      conta: { id: Id | null; apelido: string; plano: string }
      limiteAte: number | null
    }

export interface PlanUsage {
  conexao: PlanConnection
  hoje: PeriodUsage
  seteDias: PeriodUsage
  mes: PeriodUsage
}

type Cost = (provider: Provider, model: string, input: number, output: number) => number | null

export function periodSum(
  lines: UsageLine[],
  accounts: Set<Id>,
  cost: Cost,
  serverLogin = false,
): PeriodUsage {
  const r: PeriodUsage = { execucoes: 0, entrada: 0, saida: 0, equivalente: null }
  for (const l of lines) {
    const counts = l.contaId ? accounts.has(l.contaId) : serverLogin && l.provedor === 'claude-code'
    if (!counts) continue
    r.execucoes += l.execucoes
    r.entrada += l.entrada
    r.saida += l.saida
    if (l.provedor && l.modelo) {
      const v = cost(l.provedor, l.modelo, l.entrada, l.saida)
      if (v !== null) r.equivalente = (r.equivalente ?? 0) + v
    }
  }
  return r
}

export function planAccount(accounts: AiAccount[]): AiAccount | null {
  const plans = accounts.filter((c) => c.provedor === 'claude-code' && !c.removidaEm)
  plans.sort((a, b) => a.ordem - b.ordem)
  return plans.find((c) => c.estado !== 'disabled') ?? plans[0] ?? null
}

export function planConnection(account: AiAccount | null, server?: StatusClaude): PlanConnection {
  // Sem conta ativa, o motor roda o Claude Code com o login do servidor.
  if ((!account || account.estado === 'disabled') && server?.logado)
    return {
      estado: 'conectado',
      conta: { id: null, apelido: '', plano: server.plano ?? '' },
      limiteAte: null,
    }
  if (!account) return { estado: 'sem_plano' }
  const state =
    account.estado === 'active'
      ? 'conectado'
      : account.estado === 'limit'
        ? 'limite'
        : account.estado === 'invalid'
          ? 'precisa_entrar'
          : 'desativado'
  return {
    estado: state,
    conta: { id: account.id, apelido: account.apelido, plano: account.plano },
    limiteAte: account.estado === 'limit' ? account.limiteAte : null,
  }
}
