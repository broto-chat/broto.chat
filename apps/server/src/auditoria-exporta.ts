import type { BrotoEvent } from '@broto/tipos'
import { Falha } from './falha'

const PROFUNDIDADE_MAXIMA = 6

const CAMPO_SIGILOSO = /segredo|senha|password|token|secret|chave|key|cookie|authorization|valor|credencial/i

export function ocultaSegredos(v: unknown, fundo = 0): unknown {
  if (fundo > PROFUNDIDADE_MAXIMA) return '[oculto]'
  if (Array.isArray(v)) return v.map((x) => ocultaSegredos(x, fundo + 1))
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [
        k,
        CAMPO_SIGILOSO.test(k) ? '[oculto]' : ocultaSegredos(x, fundo + 1),
      ]),
    )
  }
  return v
}

export function eventoExportado(e: BrotoEvent): BrotoEvent {
  return { ...e, dados: ocultaSegredos(e.dados) as Record<string, unknown> }
}

export function emJsonLines(lista: BrotoEvent[]): string {
  return lista.map((e) => JSON.stringify(e)).join('\n') + (lista.length ? '\n' : '')
}

const paraMs = (v: string): number | null => {
  const n = /^\d+$/.test(v) ? Number(v) : Date.parse(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

export function periodoDaAuditoria(desde?: string, ate?: string): { desde?: number; ate?: number } | string {
  const f: { desde?: number; ate?: number } = {}
  if (desde) {
    const n = paraMs(desde)
    if (n === null) return 'Invalid start of the period. Use a date like 2026-12-01.'
    f.desde = n
  }
  if (ate) {
    const n = paraMs(ate)
    if (n === null) return 'Invalid end of the period. Use a date like 2026-12-31.'
    f.ate = n
  }
  if (f.desde !== undefined && f.ate !== undefined && f.desde >= f.ate) {
    return 'The start of the period must be before the end.'
  }
  return f
}

export async function enviaAuditoria(
  url: string,
  lista: BrotoEvent[],
  f: typeof fetch,
): Promise<{ ok: true } | { ok: false; erro: Falha }> {
  try {
    const r = await f(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-ndjson' },
      body: emJsonLines(lista),
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    return r.ok
      ? { ok: true }
      : { ok: false, erro: new Falha('The webhook answered {status}.', { status: r.status }) }
  } catch {
    return { ok: false, erro: new Falha('Could not reach the webhook.') }
  }
}
