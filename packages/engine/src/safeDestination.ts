import { isIP } from 'node:net'
import { checkDestination, type Resolve } from '@broto/types'

export { checkDestination, type Destination, privateAddress, type Resolve } from '@broto/types'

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
