export interface ScreenUsageSummary {
  conversaId: string | null
  agenteId: string
  em: number
  acoes: number
}

export interface ScreenUsages {
  ultimo: ScreenUsageSummary | null
  recentes: ScreenUsageSummary[]
}

export const USAGE_WINDOW_MS = 120_000
const MAX_USAGES = 20

export class UsageRecord {
  private porTela = new Map<string, ScreenUsageSummary[]>()
  constructor(private agora: () => number = Date.now) {}

  register(screen: string, agentId: string, conversationId?: string | null) {
    const t = this.agora()
    const list = this.lastPlusWindowOnes(screen, t)
    const conversation = conversationId ?? null
    const already = list.find((u) => u.conversaId === conversation && u.agenteId === agentId)
    if (already) {
      already.em = t
      already.acoes++
    } else list.push({ conversaId: conversation, agenteId: agentId, em: t, acoes: 1 })
    list.sort((a, b) => b.em - a.em)
    list.splice(MAX_USAGES)
    this.porTela.set(screen, list)
  }

  usages(screen: string): ScreenUsages {
    const t = this.agora()
    const all = this.porTela.get(screen) ?? []
    const recent = all.filter((u) => t - u.em <= USAGE_WINDOW_MS).map((u) => ({ ...u }))
    return { ultimo: all[0] ? { ...all[0] } : null, recentes: recent }
  }

  forget(screen: string) {
    this.porTela.delete(screen)
  }

  private lastPlusWindowOnes(screen: string, t: number) {
    const list = this.porTela.get(screen) ?? []
    return list.filter((u, i) => i === 0 || t - u.em <= USAGE_WINDOW_MS)
  }
}
