export interface PolicyRepeat {
  repeticoes: number
  recuoMs: number
  recuoMaxMs: number
}

export const DEFAULT_POLICY: PolicyRepeat = { repeticoes: 2, recuoMs: 1000, recuoMaxMs: 30_000 }

const TRANSIENT =
  /\b(429|500|502|503|504|529)\b|rate.?limit|overload|ECONNRESET|ETIMEDOUT|ECONNREFUSED|fetch failed|socket hang up|temporar|unavailable|indispon/i
const OVERFLOWED_O_TIME = /timed? ?out/i

export function isTransient(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error)
  return TRANSIENT.test(msg) && !OVERFLOWED_O_TIME.test(msg)
}

export function indent(p: PolicyRepeat, attempt: number, random = Math.random): number {
  const base = Math.min(p.recuoMs * 2 ** attempt, p.recuoMaxMs)
  return Math.round(base + random() * Math.min(base * 0.2, 1000))
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((ok) => {
    if (signal?.aborted) return ok()
    const t = setTimeout(ok, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        ok()
      },
      { once: true },
    )
  })

export async function withRepetition<T>(
  fn: () => Promise<T>,
  p: PolicyRepeat,
  options: {
    sinal?: AbortSignal | undefined
    aoRepetir?: (info: { tentativa: number; de: number; esperaMs: number; motivo: string }) => void
    dorme?: (ms: number, signal?: AbortSignal) => Promise<void>
    aleatorio?: () => number
  } = {},
): Promise<T> {
  const wait = options.dorme ?? sleep
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn()
    } catch (error) {
      if (options.sinal?.aborted || attempt >= p.repeticoes || !isTransient(error)) throw error
      const waitMs = indent(p, attempt, options.aleatorio)
      options.aoRepetir?.({
        tentativa: attempt + 1,
        de: p.repeticoes,
        esperaMs: waitMs,
        motivo: (error as Error).message,
      })
      await wait(waitMs, options.sinal)
      if (options.sinal?.aborted) throw error
    }
  }
}
