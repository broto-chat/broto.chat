import { isIP } from 'node:net'
import { enderecoPrivado } from '@broto/engine'

export type RegraEndereco = { redePrivada: boolean }

const ipv4 = (h: string) => {
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!m) return null
  const p = m.slice(1).map(Number)
  return p.every((n) => n <= 255) ? p : null
}

const classe4 = (p: number[]): 'loopback' | 'privado' | 'linklocal' | 'outro' => {
  const [a = 0, b = 0] = p
  if (a === 127) return 'loopback'
  if (a === 169 && b === 254) return 'linklocal'
  if (a === 0) return 'linklocal'
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'privado'
  return 'outro'
}

const classe = (hostBruto: string): 'loopback' | 'privado' | 'linklocal' | 'outro' => {
  const h = hostBruto.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost') return 'loopback'
  const v4 = ipv4(h)
  if (v4) return classe4(v4)
  if (!h.includes(':')) return 'outro'
  if (h === '::1') return 'loopback'
  if (h === '::') return 'linklocal'
  const ipv4Mapeado = h.match(/^::ffff:(.+)$/)
  if (ipv4Mapeado?.[1]) {
    const resto = ipv4Mapeado[1]
    const d = ipv4(resto)
    if (d) return classe4(d)
    const emHexaComoOUrlNormaliza = resto.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
    if (emHexaComoOUrlNormaliza?.[1] && emHexaComoOUrlNormaliza[2]) {
      const x = Number.parseInt(emHexaComoOUrlNormaliza[1], 16)
      const y = Number.parseInt(emHexaComoOUrlNormaliza[2], 16)
      return classe4([x >> 8, x & 255, y >> 8, y & 255])
    }
    return 'linklocal'
  }
  if (/^fe[89ab]/.test(h)) return 'linklocal'
  if (/^f[cd]/.test(h)) return 'privado'
  return 'outro'
}

export function recusaEnderecoLocal(v: string, regra: RegraEndereco): string | null {
  let u: URL
  try {
    u = new URL(v)
  } catch {
    return 'The address must start with http:// or https:// and have no username or password.'
  }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password)
    return 'The address must start with http:// or https:// and have no username or password.'
  const c = classe(u.hostname)
  if (c === 'loopback') return null
  if (c === 'privado' && regra.redePrivada) return null
  if (c === 'privado')
    return "The local model must be on this machine (127.0.0.1). Private network only with the administrator's option."
  return 'The local model address must be this machine (127.0.0.1 or localhost).'
}

export function recusaEnderecoNuvem(v: string, regra: RegraEndereco): string | null {
  const msg = 'The OpenAI-compatible address must be https://. A local model is added as a local account.'
  let u: URL
  try {
    u = new URL(v)
  } catch {
    return msg
  }
  if (u.protocol !== 'https:' || u.username || u.password) return msg
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  const interno =
    'The address points to this machine or to the internal network. A local model is added as a local account.'
  if (h === 'localhost' || h.endsWith('.localhost')) return interno
  const c = classe(h)
  if (c === 'loopback' || c === 'linklocal') return interno
  if (c === 'privado') return regra.redePrivada ? null : interno
  const ipLiteralReservado = isIP(h) !== 0 && enderecoPrivado(h)
  if (ipLiteralReservado) return interno
  return null
}

export function ipPrivadoLiberado(v: string): string | null {
  try {
    const h = new URL(v).hostname.replace(/^\[|\]$/g, '')
    return isIP(h) && classe(h) === 'privado' ? h : null
  } catch {
    return null
  }
}

export const MOTIVO_ENDERECO_CONTA =
  'The address of this account points to the internal network or does not use https, and the server no longer accepts it. Delete the account and sign in as a local account, or ask whoever manages the server to allow the private network.'

const MOTIVO_ENDERECO_CONTA_ANTIGO =
  'O endereço desta conta aponta para a rede interna ou não usa https, e o servidor não aceita mais. Apague a conta e entre como conta local, ou peça a quem cuida do servidor para liberar a rede privada.'

export const ehMotivoDoEndereco = (motivo: string | null | undefined) =>
  motivo === MOTIVO_ENDERECO_CONTA || motivo === MOTIVO_ENDERECO_CONTA_ANTIGO

export const laco = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]'
