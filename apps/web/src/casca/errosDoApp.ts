import { api } from '../cliente/api'
import { current } from '../cliente/store'

export interface RelatoDoApp {
  tipo: string
  mensagem: string
  pilha?: string
  onde?: string
}

export function relatoDe(motivo: unknown, onde: string): RelatoDoApp {
  const corta = (t: string, n: number) => t.slice(0, n)
  if (motivo instanceof Error)
    return {
      tipo: corta(motivo.name || 'Error', 200),
      mensagem: corta(motivo.message || 'sem detalhe', 2000),
      ...(motivo.stack ? { pilha: corta(motivo.stack, 8000) } : {}),
      onde: corta(onde, 300),
    }
  const texto = motivo === undefined || motivo === null || motivo === '' ? 'sem detalhe' : String(motivo)
  return { tipo: 'Erro', mensagem: corta(texto, 2000), onde: corta(onde, 300) }
}

export function criaRelator(envia: (r: RelatoDoApp) => void, maximo = 20) {
  const vistos = new Set<string>()
  return (r: RelatoDoApp) => {
    const chave = `${r.tipo}\n${r.mensagem}`
    if (vistos.has(chave) || vistos.size >= maximo) return
    vistos.add(chave)
    envia(r)
  }
}

export function ligaErrosAoServidor() {
  const relata = criaRelator((r) => {
    const ws = current().ws
    if (ws) api.relataErro(ws, r).catch(() => undefined)
  })
  const conta = (motivo: unknown) => {
    if (current().ws) relata(relatoDe(motivo, location.pathname))
  }
  window.addEventListener('error', (ev) => conta(ev.error ?? ev.message))
  window.addEventListener('unhandledrejection', (ev) => conta(ev.reason))
}
