const INSTALLER = 'curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh'

export type InstallationMode = 'dominio' | 'tailscale'

export function validDomain(d: string) {
  return /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d.trim().toLowerCase())
}

export function clearDomain(d: string) {
  return d
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
}

export function installationCommand(mode: InstallationMode, domain: string) {
  if (mode === 'tailscale') return `${INSTALLER} -s -- --tailscale`
  const d = clearDomain(domain)
  return validDomain(d) ? `${INSTALLER} -s -- --dominio ${d}` : null
}
