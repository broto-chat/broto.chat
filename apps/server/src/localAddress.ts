import { isIP } from 'node:net'
import { enderecoPrivado } from '@broto/engine'

export type AddressRule = { redePrivada: boolean }

const ipv4 = (h: string) => {
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!m) return null
  const p = m.slice(1).map(Number)
  return p.every((n) => n <= 255) ? p : null
}

const class4 = (p: number[]): 'loopback' | 'privado' | 'linklocal' | 'outro' => {
  const [a = 0, b = 0] = p
  if (a === 127) return 'loopback'
  if (a === 169 && b === 254) return 'linklocal'
  if (a === 0) return 'linklocal'
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'privado'
  return 'outro'
}

const kind = (rawHost: string): 'loopback' | 'privado' | 'linklocal' | 'outro' => {
  const h = rawHost.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost') return 'loopback'
  const v4 = ipv4(h)
  if (v4) return class4(v4)
  if (!h.includes(':')) return 'outro'
  if (h === '::1') return 'loopback'
  if (h === '::') return 'linklocal'
  const mappedIpv4 = h.match(/^::ffff:(.+)$/)
  if (mappedIpv4?.[1]) {
    const rest = mappedIpv4[1]
    const d = ipv4(rest)
    if (d) return class4(d)
    const hexMatch = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
    if (hexMatch?.[1] && hexMatch[2]) {
      const x = Number.parseInt(hexMatch[1], 16)
      const y = Number.parseInt(hexMatch[2], 16)
      return class4([x >> 8, x & 255, y >> 8, y & 255])
    }
    return 'linklocal'
  }
  if (/^fe[89ab]/.test(h)) return 'linklocal'
  if (/^f[cd]/.test(h)) return 'privado'
  return 'outro'
}

export function rejectLocalAddress(v: string, rule: AddressRule): string | null {
  let u: URL
  try {
    u = new URL(v)
  } catch {
    return 'The address must start with http:// or https:// and have no username or password.'
  }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password)
    return 'The address must start with http:// or https:// and have no username or password.'
  const c = kind(u.hostname)
  if (c === 'loopback') return null
  if (c === 'privado' && rule.redePrivada) return null
  if (c === 'privado')
    return "The local model must be on this machine (127.0.0.1). Private network only with the administrator's option."
  return 'The local model address must be this machine (127.0.0.1 or localhost).'
}

export function rejectCloudAddress(v: string, rule: AddressRule): string | null {
  const msg = 'The OpenAI-compatible address must be https://. A local model is added as a local account.'
  let u: URL
  try {
    u = new URL(v)
  } catch {
    return msg
  }
  if (u.protocol !== 'https:' || u.username || u.password) return msg
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  const internal =
    'The address points to this machine or to the internal network. A local model is added as a local account.'
  if (h === 'localhost' || h.endsWith('.localhost')) return internal
  const c = kind(h)
  if (c === 'loopback' || c === 'linklocal') return internal
  if (c === 'privado') return rule.redePrivada ? null : internal
  const ipLiteralReservado = isIP(h) !== 0 && enderecoPrivado(h)
  if (ipLiteralReservado) return internal
  return null
}

export function privateReleasedIp(v: string): string | null {
  try {
    const h = new URL(v).hostname.replace(/^\[|\]$/g, '')
    return isIP(h) && kind(h) === 'privado' ? h : null
  } catch {
    return null
  }
}

export const ACCOUNT_ADDRESS_REASON =
  'The address of this account points to the internal network or does not use https, and the server no longer accepts it. Delete the account and sign in as a local account, or ask whoever manages the server to allow the private network.'

const OLD_ACCOUNT_ADDRESS_REASON =
  'O endereço desta conta aponta para a rede interna ou não usa https, e o servidor não aceita mais. Apague a conta e entre como conta local, ou peça a quem cuida do servidor para liberar a rede privada.'

export const isAddressReason = (reason: string | null | undefined) =>
  reason === ACCOUNT_ADDRESS_REASON || reason === OLD_ACCOUNT_ADDRESS_REASON

export const loop = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]'
