export type FailureType = 'limite' | 'sem_credito' | 'auth' | 'transitoria' | 'outra'

export type ClassifiedFailure = {
  tipo: FailureType
  pausadaAteMs: number | null
  valeTrocarParaReserva: boolean
}

type ProviderFailureInput = {
  status?: number
  mensagem?: string
  cabecalhos?: Record<string, string | undefined>
}

const DEFAULT_PAUSE_MS = 5 * 60_000
const MAX_PAUSE_MS = 24 * 3_600_000

function cab(c: ProviderFailureInput['cabecalhos'], name: string): string | undefined {
  if (!c) return undefined
  const k = Object.keys(c).find((x) => x.toLowerCase() === name)
  return k ? c[k] : undefined
}

function headerReset(c: ProviderFailureInput['cabecalhos'], now: number): number | null {
  const ra = cab(c, 'retry-after')
  if (ra) {
    const s = Number(ra)
    if (Number.isFinite(s) && s >= 0) return now + Math.min(s * 1000, MAX_PAUSE_MS)
    const d = Date.parse(ra)
    if (!Number.isNaN(d)) return Math.min(Math.max(d, now), now + MAX_PAUSE_MS)
  }
  const rr = cab(c, 'anthropic-ratelimit-requests-reset') ?? cab(c, 'x-ratelimit-reset')
  if (rr) {
    const d = Date.parse(rr)
    if (!Number.isNaN(d)) return Math.min(Math.max(d, now), now + MAX_PAUSE_MS)
  }
  return null
}

export function classifyFailure(e: ProviderFailureInput, now = Date.now()): ClassifiedFailure {
  const msg = (e.mensagem ?? '').slice(0, 300).toLowerCase()
  const withoutCredit = e.status === 402 || /credit|saldo|billing|quota exceeded|insufficient/.test(msg)
  if (withoutCredit) {
    return { tipo: 'sem_credito', pausadaAteMs: now + MAX_PAUSE_MS, valeTrocarParaReserva: true }
  }
  if (e.status === 429 || /rate.?limit|usage limit|limite de uso/.test(msg)) {
    const reset = headerReset(e.cabecalhos, now) ?? now + DEFAULT_PAUSE_MS
    return { tipo: 'limite', pausadaAteMs: reset, valeTrocarParaReserva: true }
  }
  if (e.status === 401 || e.status === 403)
    return { tipo: 'auth', pausadaAteMs: null, valeTrocarParaReserva: true }
  if (e.status === 408 || e.status === 409 || (e.status !== undefined && e.status >= 500)) {
    return { tipo: 'transitoria', pausadaAteMs: null, valeTrocarParaReserva: false }
  }
  return { tipo: 'outra', pausadaAteMs: null, valeTrocarParaReserva: false }
}
