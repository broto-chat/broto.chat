import { isIP } from 'node:net'

const INTERNAL_V4_RANGES = (
  [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
  ] as const
).map(([base, bits]) => ({ base: v4ForNumber(base), mascara: (0xffffffff << (32 - bits)) >>> 0 }))

function v4ForNumber(ip: string): number {
  return ip.split('.').reduce((n, p) => n * 256 + Number(p), 0)
}

function privateV4(ip: string): boolean {
  const n = v4ForNumber(ip)
  return INTERNAL_V4_RANGES.some(({ base, mascara }) => (n & mascara) >>> 0 === base)
}

function expandV6(ip: string): number[] | null {
  let text =
    ip
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .split('%')[0] ?? ''
  const v4 = text.match(/(\d+\.\d+\.\d+\.\d+)$/)
  if (v4?.[1]) {
    const n = v4ForNumber(v4[1])
    text = `${text.slice(0, -v4[1].length)}${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`
  }
  const [head = '', tail] = text.split('::')
  const a = head ? head.split(':') : []
  const b = tail ? tail.split(':') : []
  const miss = 8 - a.length - b.length
  if (tail === undefined && miss !== 0) return null
  const parts = [...a, ...Array(Math.max(miss, 0)).fill('0'), ...b]
  if (parts.length !== 8) return null
  return parts.map((p) => Number.parseInt(p || '0', 16))
}

function privateV6(ip: string): boolean {
  const g = expandV6(ip)
  if (!g) return true
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = g
  const zeros5 = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0
  const noneOrLoopback = zeros5 && g5 === 0 && g6 === 0 && (g7 === 0 || g7 === 1)
  const mappedV4 = zeros5 && g5 === 0xffff
  const compatibleOldV4 = zeros5 && g5 === 0
  const nat64 = g0 === 0x64 && g1 === 0xff9b
  const linkLocal = (g0 & 0xffc0) === 0xfe80
  const singleLocal = (g0 & 0xfe00) === 0xfc00
  const multicast = (g0 & 0xff00) === 0xff00
  const sixForFour = g0 === 0x2002
  const endV4 = () => `${g6 >> 8}.${g6 & 255}.${g7 >> 8}.${g7 & 255}`
  if (noneOrLoopback) return true
  if (mappedV4 || compatibleOldV4 || nat64) return privateV4(endV4())
  if (linkLocal || singleLocal || multicast) return true
  if (sixForFour) return privateV4(`${g1 >> 8}.${g1 & 255}.${g2 >> 8}.${g2 & 255}`)
  return false
}

export function privateAddress(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '')
  const type = isIP(clean.split('%')[0] ?? '')
  if (type === 4) return privateV4(clean)
  if (type === 6) return privateV6(clean)
  return true
}

export type Resolve = (host: string) => Promise<string[]>

export type Destination = { ok: true; enderecos: string[] } | { ok: false; motivo: string }

export async function checkDestination(
  url: string,
  resolve: Resolve,
  exceptions: readonly string[] = [],
  forbidden: readonly string[] = [],
): Promise<Destination> {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return { ok: false, motivo: 'Invalid address.' }
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return { ok: false, motivo: 'Only http and https.' }
  }
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  const withPort = u.port ? `${host}:${u.port}` : host
  const inIn = (list: readonly string[], x: string) => list.some((e) => e.toLowerCase() === x)
  const ownServerPort = u.port !== '' && inIn(forbidden, withPort)
  if (ownServerPort && !inIn(exceptions, withPort)) {
    return {
      ok: false,
      motivo: `${withPort} is the broto server itself. Add ${withPort} to the exceptions list to allow it.`,
    }
  }
  if (inIn(exceptions, host) || inIn(exceptions, withPort)) {
    return { ok: true, enderecos: [] }
  }
  let addresses: string[]
  if (isIP(host)) {
    addresses = [host]
  } else {
    try {
      addresses = await resolve(host)
    } catch {
      return { ok: false, motivo: 'Could not resolve the address.' }
    }
  }
  if (addresses.length === 0) return { ok: false, motivo: 'Could not resolve the address.' }
  if (addresses.some(privateAddress)) {
    return {
      ok: false,
      motivo: `${host} points to the internal network. Ask for an exception in the workspace.`,
    }
  }
  return { ok: true, enderecos: addresses }
}

export const resolveFromSystem: Resolve = async (host) => {
  const { lookup } = await import('node:dns/promises')
  return (await lookup(host, { all: true, verbatim: true })).map((r) => r.address)
}

export function pinnedRequest(
  url: string,
  init: RequestInit,
  ip?: string,
): { url: string; init: RequestInit } {
  if (!ip) return { url, init }
  const u = new URL(url)
  const name = u.hostname.replace(/^\[|\]$/g, '')
  if (isIP(name)) return { url, init }
  const host = u.host
  u.hostname = isIP(ip) === 6 ? `[${ip}]` : ip
  const headers = new Headers(init.headers)
  headers.set('host', host)
  const pinned: RequestInit & { tls?: { servername: string } } = { ...init, headers }
  if (u.protocol === 'https:') pinned.tls = { servername: name }
  return { url: u.toString(), init: pinned }
}

const ERRORS_WITHOUT_OPEN_CONNECTION = new Set([
  'ConnectionRefused',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ConnectionTimeout',
  'ETIMEDOUT',
])

function firstIpv4(addresses: string[]): string[] {
  return [...addresses.filter((e) => isIP(e) === 4), ...addresses.filter((e) => isIP(e) !== 4)]
}

export async function pinnedFetch(url: string, init: RequestInit, addresses: string[]): Promise<Response> {
  const ips = firstIpv4(addresses)
  if (ips.length === 0) return fetch(url, init)
  let last: unknown
  for (const ip of ips) {
    const p = pinnedRequest(url, init, ip)
    try {
      return await fetch(p.url, p.init)
    } catch (e) {
      const code = (e as { code?: string }).code ?? ''
      if (!ERRORS_WITHOUT_OPEN_CONNECTION.has(code)) throw e
      last = e
    }
  }
  throw last
}

export interface NetworkOptions {
  resolver?: Resolve
  excecoes?: readonly string[]
  proibidos?: readonly string[]
  fetch?: (url: string, init: RequestInit, addresses: string[]) => Promise<Response>
  confere?: (url: string) => void
  maxSaltos?: number
}

const REDIRECT = new Set([301, 302, 303, 307, 308])
const CREDENTIAL_HEADERS = ['authorization', 'cookie', 'proxy-authorization']

export async function safeSearch(
  url: string,
  init: RequestInit = {},
  o: NetworkOptions = {},
): Promise<Response> {
  const search = o.fetch ?? pinnedFetch
  const resolve = o.resolver ?? resolveFromSystem
  let current = url
  let request: RequestInit = { ...init, redirect: 'manual' }
  for (let leap = 0; ; leap++) {
    o.confere?.(current)
    const d = await checkDestination(current, resolve, o.excecoes, o.proibidos)
    if (!d.ok) throw new Error(d.motivo)
    const r = await search(current, request, d.enderecos)
    const destination = r.headers.get('location')
    if (!REDIRECT.has(r.status) || !destination) return r
    if (leap >= (o.maxSaltos ?? 5)) throw new Error('Redirecionamentos demais.')
    await r.body?.cancel().catch(() => {})
    const before = new URL(current)
    current = new URL(destination, current).toString()
    if (new URL(current).origin !== before.origin && request.headers) {
      const h = new Headers(request.headers)
      for (const n of CREDENTIAL_HEADERS) h.delete(n)
      request = { ...request, headers: h }
    }
    const method = (request.method ?? 'GET').toUpperCase()
    if (
      r.status === 303 ||
      ((r.status === 301 || r.status === 302) && method !== 'GET' && method !== 'HEAD')
    ) {
      const { body: _body, ...resto } = request
      request = { ...resto, method: 'GET' }
    }
  }
}
