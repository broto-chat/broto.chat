import { translate } from '@broto/types'

export interface Pairing {
  base: string
  bilhete: string
}

export function readPairingLink(text: string): Pairing | null {
  let u: URL
  try {
    u = new URL(text.trim())
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && localAddress(u.hostname))) return null
  if (!/\/(?:pair|parear)\/?$/.test(u.pathname)) return null
  const ticket = new URLSearchParams(u.hash.replace(/^#/, '')).get('bilhete') ?? ''
  if (!/^pc_[\w-]{20,}$/.test(ticket)) return null
  const base = `${u.origin}${u.pathname.replace(/\/(?:pair|parear)\/?$/, '')}`
  return { base, bilhete: ticket }
}

function localAddress(host: string) {
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.local') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  )
}

export function linkReason(text: string): string {
  let u: URL
  try {
    u = new URL(text.trim())
  } catch {
    return translate('link.notQr')
  }
  if (u.protocol === 'http:' && !localAddress(u.hostname)) return translate('link.https')
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return translate('link.notBroto')
  if (!/\/(?:pair|parear)\/?$/.test(u.pathname)) return translate('link.address')
  return translate('link.expired')
}
