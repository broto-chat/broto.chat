export const MAX_TRIGGERS_PER_HOUR = 20
const HOUR_MS = 3_600_000

export class HourLimit {
  private marcas = new Map<string, number[]>()
  private cortadas = new Map<string, number>()

  constructor(private max = MAX_TRIGGERS_PER_HOUR) {}

  attempt(id: string, now: number): boolean {
    const alive = (this.marcas.get(id) ?? []).filter((t) => now - t < HOUR_MS)
    if (alive.length >= this.max) {
      this.marcas.set(id, alive)
      this.cortadas.set(id, now)
      return false
    }
    alive.push(now)
    this.marcas.set(id, alive)
    return true
  }

  cut(id: string, now: number): boolean {
    const t = this.cortadas.get(id)
    return t !== undefined && now - t < HOUR_MS
  }
}
