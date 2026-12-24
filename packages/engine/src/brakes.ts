export interface BrakePolicy {
  tetoTrabalhos: number
  janelaTetoMs: number
  janelaAlertaMs: number
}

export const DEFAULT_BRAKES: BrakePolicy = {
  tetoTrabalhos: 30,
  janelaTetoMs: 10 * 60_000,
  janelaAlertaMs: 60_000,
}

export const MAX_ALERTS = 1000

export class Brakes {
  private readonly inicios = new Map<string, number[]>()
  private readonly alertas = new Map<string, { desde: number; suprimidos: number }>()
  private readonly avisosTeto = new Map<string, number>()

  constructor(private readonly p: BrakePolicy = DEFAULT_BRAKES) {}

  started(agentId: string, t: number): number {
    const alive = (this.inicios.get(agentId) ?? []).filter((x) => t - x < this.p.janelaTetoMs)
    this.inicios.set(agentId, alive)
    return alive.length
  }

  canStart(agentId: string, t: number): boolean {
    if (this.p.tetoTrabalhos <= 0) return true
    if (this.started(agentId, t) >= this.p.tetoTrabalhos) return false
    this.inicios.get(agentId)?.push(t)
    return true
  }

  shouldNotifyCeiling(agentId: string, t: number): boolean {
    const before = this.avisosTeto.get(agentId)
    if (before !== undefined && t - before < this.p.janelaTetoMs) return false
    this.avisosTeto.set(agentId, t)
    return true
  }

  summarizeAlert(agentId: string, origin: string, t: number): number {
    if (this.p.janelaAlertaMs <= 0) return 0
    const k = `${agentId}|${origin}`
    const a = this.alertas.get(k)
    if (a && t - a.desde < this.p.janelaAlertaMs) {
      a.suprimidos++
      return a.suprimidos
    }
    this.alertas.delete(k)
    this.alertas.set(k, { desde: t, suprimidos: 0 })
    this.pruneExpiredAndMoreOld(t)
    return 0
  }

  private pruneExpiredAndMoreOld(t: number): void {
    if (this.alertas.size <= MAX_ALERTS) return
    for (const [k, a] of this.alertas) {
      if (t - a.desde >= this.p.janelaAlertaMs) this.alertas.delete(k)
    }
    for (const k of this.alertas.keys()) {
      if (this.alertas.size <= MAX_ALERTS) break
      this.alertas.delete(k)
    }
  }

  get alertasGuardados(): number {
    return this.alertas.size
  }
}
