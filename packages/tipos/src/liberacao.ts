export const ARQUIVO_LIBERACAO = 'liberacao.json'

export function percentualLiberado(texto: string | null): number {
  if (texto === null) return 100
  try {
    const j = JSON.parse(texto) as unknown
    const p = j && typeof j === 'object' ? (j as { percentual?: unknown }).percentual : undefined
    return typeof p === 'number' && Number.isInteger(p) && p >= 0 && p <= 100 ? p : 100
  } catch {
    return 100
  }
}

export function numeroValido(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 99
}

export function sorteiaNumero(aleatorio: () => number = Math.random): number {
  return Math.min(99, Math.max(0, Math.floor(aleatorio() * 100)))
}

export function liberadaPara(numero: number, percentual: number): boolean {
  return numeroValido(numero) && numero < percentual
}
