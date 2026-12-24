export const RELEASE_FILE = 'liberacao.json'

export function releasedPercent(text: string | null): number {
  if (text === null) return 100
  try {
    const j = JSON.parse(text) as unknown
    const p = j && typeof j === 'object' ? (j as { percentual?: unknown }).percentual : undefined
    return typeof p === 'number' && Number.isInteger(p) && p >= 0 && p <= 100 ? p : 100
  } catch {
    return 100
  }
}

export function validNumber(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 99
}

export function drawNumber(random: () => number = Math.random): number {
  return Math.min(99, Math.max(0, Math.floor(random() * 100)))
}

export function releasedFor(number: number, percent: number): boolean {
  return validNumber(number) && number < percent
}
