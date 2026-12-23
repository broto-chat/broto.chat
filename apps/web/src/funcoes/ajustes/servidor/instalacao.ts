const INSTALADOR = 'curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh'

export type ModoInstalacao = 'dominio' | 'tailscale'

export function dominioValido(d: string) {
  return /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d.trim().toLowerCase())
}

export function limpaDominio(d: string) {
  return d
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
}

export function comandoDeInstalacao(modo: ModoInstalacao, dominio: string) {
  if (modo === 'tailscale') return `${INSTALADOR} -s -- --tailscale`
  const d = limpaDominio(dominio)
  return dominioValido(d) ? `${INSTALADOR} -s -- --dominio ${d}` : null
}
