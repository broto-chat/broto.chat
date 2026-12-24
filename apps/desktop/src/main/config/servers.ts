const MAXIMO = 6

export function normaliza(e: string) {
  let t = e.trim().replace(/\/+$/, '')
  if (!/^https?:\/\//.test(t))
    t = /^(localhost|127\.|\d+\.\d+\.\d+\.\d+)/.test(t) ? `http://${t}` : `https://${t}`
  return t
}

export function lembra(lista: readonly string[], endereco: string): string[] {
  return [endereco, ...lista.filter((x) => x !== endereco)].slice(0, MAXIMO)
}

export function servidoresConhecidos(c: {
  modo: string | null
  endereco: string
  servidores: readonly string[]
}): string[] {
  const atual = c.modo === 'servidor' && c.endereco ? [c.endereco] : []
  return [...new Set([...atual, ...c.servidores])].slice(0, MAXIMO)
}
