export interface Pareamento {
  base: string
  bilhete: string
}

export function leLinkDePareamento(texto: string): Pareamento | null {
  let u: URL
  try {
    u = new URL(texto.trim())
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && enderecoLocal(u.hostname))) return null
  if (!/\/parear\/?$/.test(u.pathname)) return null
  const bilhete = new URLSearchParams(u.hash.replace(/^#/, '')).get('bilhete') ?? ''
  if (!/^pc_[\w-]{20,}$/.test(bilhete)) return null
  const base = `${u.origin}${u.pathname.replace(/\/parear\/?$/, '')}`
  return { base, bilhete }
}

function enderecoLocal(host: string) {
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.local') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  )
}

export function motivoDoLink(texto: string): string {
  let u: URL
  try {
    u = new URL(texto.trim())
  } catch {
    return 'Este não é o link do QR. No broto (no computador ou na VPS), abra Ajustes e depois Celular.'
  }
  if (u.protocol === 'http:' && !enderecoLocal(u.hostname))
    return 'O celular só entra por HTTPS fora da rede de casa. Instale o broto na VPS com um domínio ou pelo Tailscale.'
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'Este não é o link do QR do broto.'
  if (!/\/parear\/?$/.test(u.pathname))
    return 'Este é o endereço do broto, não o link do QR. Abra Ajustes e depois Celular nele.'
  return 'Este QR já venceu ou está incompleto. Gere outro em Ajustes e depois Celular.'
}
