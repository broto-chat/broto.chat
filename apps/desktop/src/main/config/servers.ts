const MAXIMUM = 6

export function normalize(e: string) {
  let t = e.trim().replace(/\/+$/, '')
  if (!/^https?:\/\//.test(t))
    t = /^(localhost|127\.|\d+\.\d+\.\d+\.\d+)/.test(t) ? `http://${t}` : `https://${t}`
  return t
}

export function remember(list: readonly string[], address: string): string[] {
  return [address, ...list.filter((x) => x !== address)].slice(0, MAXIMUM)
}

export function knownServers(c: {
  modo: string | null
  endereco: string
  servidores: readonly string[]
}): string[] {
  const current = c.modo === 'servidor' && c.endereco ? [c.endereco] : []
  return [...new Set([...current, ...c.servidores])].slice(0, MAXIMUM)
}
