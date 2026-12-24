import type { BrotoEvent } from '@broto/types'
import { Failure } from './failure'

const MAXIMUM_DEPTH = 6

const CONFIDENTIAL_FIELD =
  /segredo|senha|password|token|secret|chave|key|cookie|authorization|valor|credencial/i

export function hiddenSecrets(v: unknown, merged = 0): unknown {
  if (merged > MAXIMUM_DEPTH) return '[oculto]'
  if (Array.isArray(v)) return v.map((x) => hiddenSecrets(x, merged + 1))
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [
        k,
        CONFIDENTIAL_FIELD.test(k) ? '[oculto]' : hiddenSecrets(x, merged + 1),
      ]),
    )
  }
  return v
}

export function exportedEvent(e: BrotoEvent): BrotoEvent {
  return { ...e, dados: hiddenSecrets(e.dados) as Record<string, unknown> }
}

export function inJsonLines(list: BrotoEvent[]): string {
  return list.map((e) => JSON.stringify(e)).join('\n') + (list.length ? '\n' : '')
}

const toMs = (v: string): number | null => {
  const n = /^\d+$/.test(v) ? Number(v) : Date.parse(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

export function auditPeriod(since?: string, until?: string): { desde?: number; ate?: number } | string {
  const f: { desde?: number; ate?: number } = {}
  if (since) {
    const n = toMs(since)
    if (n === null) return 'Invalid start of the period. Use a date like 2026-12-01.'
    f.desde = n
  }
  if (until) {
    const n = toMs(until)
    if (n === null) return 'Invalid end of the period. Use a date like 2026-12-31.'
    f.ate = n
  }
  if (f.desde !== undefined && f.ate !== undefined && f.desde >= f.ate) {
    return 'The start of the period must be before the end.'
  }
  return f
}

export async function sendAudit(
  url: string,
  list: BrotoEvent[],
  f: typeof fetch,
): Promise<{ ok: true } | { ok: false; erro: Failure }> {
  try {
    const r = await f(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-ndjson' },
      body: inJsonLines(list),
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    return r.ok
      ? { ok: true }
      : { ok: false, erro: new Failure('The webhook answered {status}.', { status: r.status }) }
  } catch {
    return { ok: false, erro: new Failure('Could not reach the webhook.') }
  }
}
