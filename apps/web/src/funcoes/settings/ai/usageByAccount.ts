import type { UsageLine } from '../../../cliente/planUsage'

export function usageByAccount(lines: UsageLine[]) {
  const usage = new Map<string, { execucoes: number; tokens: number }>()
  for (const l of lines) {
    if (!l.conta) continue
    const u = usage.get(l.conta.id) ?? { execucoes: 0, tokens: 0 }
    usage.set(l.conta.id, {
      execucoes: u.execucoes + l.execucoes,
      tokens: u.tokens + l.entrada + l.saida,
    })
  }
  return usage
}
