export interface PoliticaFreios {
  tetoTrabalhos: number
  janelaTetoMs: number
  janelaAlertaMs: number
}

export const FREIOS_PADRAO: PoliticaFreios = {
  tetoTrabalhos: 30,
  janelaTetoMs: 10 * 60_000,
  janelaAlertaMs: 60_000,
}

export const MAX_ALERTAS = 1000

export class Freios {
  private readonly inicios = new Map<string, number[]>()
  private readonly alertas = new Map<string, { desde: number; suprimidos: number }>()
  private readonly avisosTeto = new Map<string, number>()

  constructor(private readonly p: PoliticaFreios = FREIOS_PADRAO) {}

  iniciados(agenteId: string, t: number): number {
    const vivos = (this.inicios.get(agenteId) ?? []).filter((x) => t - x < this.p.janelaTetoMs)
    this.inicios.set(agenteId, vivos)
    return vivos.length
  }

  podeIniciar(agenteId: string, t: number): boolean {
    if (this.p.tetoTrabalhos <= 0) return true
    if (this.iniciados(agenteId, t) >= this.p.tetoTrabalhos) return false
    this.inicios.get(agenteId)?.push(t)
    return true
  }

  deveAvisarTeto(agenteId: string, t: number): boolean {
    const antes = this.avisosTeto.get(agenteId)
    if (antes !== undefined && t - antes < this.p.janelaTetoMs) return false
    this.avisosTeto.set(agenteId, t)
    return true
  }

  resumeAlerta(agenteId: string, origem: string, t: number): number {
    if (this.p.janelaAlertaMs <= 0) return 0
    const k = `${agenteId}|${origem}`
    const a = this.alertas.get(k)
    if (a && t - a.desde < this.p.janelaAlertaMs) {
      a.suprimidos++
      return a.suprimidos
    }
    this.alertas.delete(k)
    this.alertas.set(k, { desde: t, suprimidos: 0 })
    this.podaVencidasEMaisAntigas(t)
    return 0
  }

  private podaVencidasEMaisAntigas(t: number): void {
    if (this.alertas.size <= MAX_ALERTAS) return
    for (const [k, a] of this.alertas) {
      if (t - a.desde >= this.p.janelaAlertaMs) this.alertas.delete(k)
    }
    for (const k of this.alertas.keys()) {
      if (this.alertas.size <= MAX_ALERTAS) break
      this.alertas.delete(k)
    }
  }

  get alertasGuardados(): number {
    return this.alertas.size
  }
}
