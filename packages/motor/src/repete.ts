export interface PoliticaRepete {
  repeticoes: number
  recuoMs: number
  recuoMaxMs: number
}

export const POLITICA_PADRAO: PoliticaRepete = { repeticoes: 2, recuoMs: 1000, recuoMaxMs: 30_000 }

const TRANSITORIO =
  /\b(429|500|502|503|504|529)\b|rate.?limit|overload|ECONNRESET|ETIMEDOUT|ECONNREFUSED|fetch failed|socket hang up|temporar|unavailable|indispon/i
const ESTOUROU_O_TEMPO = /timed? ?out/i

export function ehTransitorio(erro: unknown): boolean {
  const msg = erro instanceof Error ? erro.message : String(erro)
  return TRANSITORIO.test(msg) && !ESTOUROU_O_TEMPO.test(msg)
}

export function recuo(p: PoliticaRepete, tentativa: number, aleatorio = Math.random): number {
  const base = Math.min(p.recuoMs * 2 ** tentativa, p.recuoMaxMs)
  return Math.round(base + aleatorio() * Math.min(base * 0.2, 1000))
}

const dorme = (ms: number, sinal?: AbortSignal) =>
  new Promise<void>((ok) => {
    if (sinal?.aborted) return ok()
    const t = setTimeout(ok, ms)
    sinal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        ok()
      },
      { once: true },
    )
  })

export async function comRepeticao<T>(
  fn: () => Promise<T>,
  p: PoliticaRepete,
  opcoes: {
    sinal?: AbortSignal | undefined
    aoRepetir?: (info: { tentativa: number; de: number; esperaMs: number; motivo: string }) => void
    dorme?: (ms: number, sinal?: AbortSignal) => Promise<void>
    aleatorio?: () => number
  } = {},
): Promise<T> {
  const espera = opcoes.dorme ?? dorme
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await fn()
    } catch (erro) {
      if (opcoes.sinal?.aborted || tentativa >= p.repeticoes || !ehTransitorio(erro)) throw erro
      const esperaMs = recuo(p, tentativa, opcoes.aleatorio)
      opcoes.aoRepetir?.({
        tentativa: tentativa + 1,
        de: p.repeticoes,
        esperaMs,
        motivo: (erro as Error).message,
      })
      await espera(esperaMs, opcoes.sinal)
      if (opcoes.sinal?.aborted) throw erro
    }
  }
}
