export const MAX_DISPAROS_HORA = 20
const HORA_MS = 3_600_000

export class LimiteHora {
  private marcas = new Map<string, number[]>()
  private cortadas = new Map<string, number>()

  constructor(private max = MAX_DISPAROS_HORA) {}

  tenta(id: string, agora: number): boolean {
    const vivas = (this.marcas.get(id) ?? []).filter((t) => agora - t < HORA_MS)
    if (vivas.length >= this.max) {
      this.marcas.set(id, vivas)
      this.cortadas.set(id, agora)
      return false
    }
    vivas.push(agora)
    this.marcas.set(id, vivas)
    return true
  }

  cortou(id: string, agora: number): boolean {
    const t = this.cortadas.get(id)
    return t !== undefined && agora - t < HORA_MS
  }
}
