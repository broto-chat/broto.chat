import { api } from '../cliente/api'
import { current } from '../cliente/store'

export interface AppReport {
  tipo: string
  mensagem: string
  pilha?: string
  onde?: string
}

export function reportOf(reason: unknown, where: string): AppReport {
  const cut = (t: string, n: number) => t.slice(0, n)
  if (reason instanceof Error)
    return {
      tipo: cut(reason.name || 'Error', 200),
      mensagem: cut(reason.message || 'sem detalhe', 2000),
      ...(reason.stack ? { pilha: cut(reason.stack, 8000) } : {}),
      onde: cut(where, 300),
    }
  const text = reason === undefined || reason === null || reason === '' ? 'sem detalhe' : String(reason)
  return { tipo: 'Erro', mensagem: cut(text, 2000), onde: cut(where, 300) }
}

export function createReporter(send: (r: AppReport) => void, limit = 20) {
  const seen = new Set<string>()
  return (r: AppReport) => {
    const key = `${r.tipo}\n${r.mensagem}`
    if (seen.has(key) || seen.size >= limit) return
    seen.add(key)
    send(r)
  }
}

export function sendErrorsToServer() {
  const report = createReporter((r) => {
    const ws = current().ws
    if (ws) api.relataErro(ws, r).catch(() => undefined)
  })
  const count = (reason: unknown) => {
    if (current().ws) report(reportOf(reason, location.pathname))
  }
  window.addEventListener('error', (ev) => count(ev.error ?? ev.message))
  window.addEventListener('unhandledrejection', (ev) => count(ev.reason))
}
