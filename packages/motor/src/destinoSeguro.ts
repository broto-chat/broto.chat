import { isIP } from 'node:net'

const FAIXAS_V4_INTERNAS = (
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
).map(([base, bits]) => ({ base: v4ParaNumero(base), mascara: (0xffffffff << (32 - bits)) >>> 0 }))

function v4ParaNumero(ip: string): number {
  return ip.split('.').reduce((n, p) => n * 256 + Number(p), 0)
}

function v4Privado(ip: string): boolean {
  const n = v4ParaNumero(ip)
  return FAIXAS_V4_INTERNAS.some(({ base, mascara }) => (n & mascara) >>> 0 === base)
}

function expandirV6(ip: string): number[] | null {
  let texto =
    ip
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .split('%')[0] ?? ''
  const v4 = texto.match(/(\d+\.\d+\.\d+\.\d+)$/)
  if (v4?.[1]) {
    const n = v4ParaNumero(v4[1])
    texto = `${texto.slice(0, -v4[1].length)}${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`
  }
  const [cabeca = '', cauda] = texto.split('::')
  const a = cabeca ? cabeca.split(':') : []
  const b = cauda ? cauda.split(':') : []
  const faltam = 8 - a.length - b.length
  if (cauda === undefined && faltam !== 0) return null
  const partes = [...a, ...Array(Math.max(faltam, 0)).fill('0'), ...b]
  if (partes.length !== 8) return null
  return partes.map((p) => Number.parseInt(p || '0', 16))
}

function v6Privado(ip: string): boolean {
  const g = expandirV6(ip)
  if (!g) return true
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = g
  const zeros5 = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0
  const nenhumOuLoopback = zeros5 && g5 === 0 && g6 === 0 && (g7 === 0 || g7 === 1)
  const v4Mapeado = zeros5 && g5 === 0xffff
  const v4CompativelAntigo = zeros5 && g5 === 0
  const nat64 = g0 === 0x64 && g1 === 0xff9b
  const linkLocal = (g0 & 0xffc0) === 0xfe80
  const localUnico = (g0 & 0xfe00) === 0xfc00
  const multicast = (g0 & 0xff00) === 0xff00
  const seisParaQuatro = g0 === 0x2002
  const v4DoFim = () => `${g6 >> 8}.${g6 & 255}.${g7 >> 8}.${g7 & 255}`
  if (nenhumOuLoopback) return true
  if (v4Mapeado || v4CompativelAntigo || nat64) return v4Privado(v4DoFim())
  if (linkLocal || localUnico || multicast) return true
  if (seisParaQuatro) return v4Privado(`${g1 >> 8}.${g1 & 255}.${g2 >> 8}.${g2 & 255}`)
  return false
}

export function enderecoPrivado(ip: string): boolean {
  const limpo = ip.replace(/^\[|\]$/g, '')
  const tipo = isIP(limpo.split('%')[0] ?? '')
  if (tipo === 4) return v4Privado(limpo)
  if (tipo === 6) return v6Privado(limpo)
  return true
}

export type Resolver = (host: string) => Promise<string[]>

export type Destino = { ok: true; enderecos: string[] } | { ok: false; motivo: string }

export async function conferirDestino(
  url: string,
  resolver: Resolver,
  excecoes: readonly string[] = [],
  proibidos: readonly string[] = [],
): Promise<Destino> {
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
  const comPorta = u.port ? `${host}:${u.port}` : host
  const na = (lista: readonly string[], x: string) => lista.some((e) => e.toLowerCase() === x)
  const portaDoProprioServidor = u.port !== '' && na(proibidos, comPorta)
  if (portaDoProprioServidor && !na(excecoes, comPorta)) {
    return {
      ok: false,
      motivo: `${comPorta} is the broto server itself. Add ${comPorta} to the exceptions list to allow it.`,
    }
  }
  if (na(excecoes, host) || na(excecoes, comPorta)) {
    return { ok: true, enderecos: [] }
  }
  let enderecos: string[]
  if (isIP(host)) {
    enderecos = [host]
  } else {
    try {
      enderecos = await resolver(host)
    } catch {
      return { ok: false, motivo: 'Could not resolve the address.' }
    }
  }
  if (enderecos.length === 0) return { ok: false, motivo: 'Could not resolve the address.' }
  if (enderecos.some(enderecoPrivado)) {
    return {
      ok: false,
      motivo: `${host} points to the internal network. Ask for an exception in the workspace.`,
    }
  }
  return { ok: true, enderecos }
}

export const resolverDoSistema: Resolver = async (host) => {
  const { lookup } = await import('node:dns/promises')
  return (await lookup(host, { all: true, verbatim: true })).map((r) => r.address)
}

export function pedidoFixado(
  url: string,
  init: RequestInit,
  ip?: string,
): { url: string; init: RequestInit } {
  if (!ip) return { url, init }
  const u = new URL(url)
  const nome = u.hostname.replace(/^\[|\]$/g, '')
  if (isIP(nome)) return { url, init }
  const host = u.host
  u.hostname = isIP(ip) === 6 ? `[${ip}]` : ip
  const headers = new Headers(init.headers)
  headers.set('host', host)
  const fixado: RequestInit & { tls?: { servername: string } } = { ...init, headers }
  if (u.protocol === 'https:') fixado.tls = { servername: nome }
  return { url: u.toString(), init: fixado }
}

const ERROS_SEM_CONEXAO_ABERTA = new Set([
  'ConnectionRefused',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ConnectionTimeout',
  'ETIMEDOUT',
])

function ipv4Primeiro(enderecos: string[]): string[] {
  return [...enderecos.filter((e) => isIP(e) === 4), ...enderecos.filter((e) => isIP(e) !== 4)]
}

export async function fetchFixado(url: string, init: RequestInit, enderecos: string[]): Promise<Response> {
  const ips = ipv4Primeiro(enderecos)
  if (ips.length === 0) return fetch(url, init)
  let ultimo: unknown
  for (const ip of ips) {
    const p = pedidoFixado(url, init, ip)
    try {
      return await fetch(p.url, p.init)
    } catch (e) {
      const codigo = (e as { code?: string }).code ?? ''
      if (!ERROS_SEM_CONEXAO_ABERTA.has(codigo)) throw e
      ultimo = e
    }
  }
  throw ultimo
}

export interface OpcoesRede {
  resolver?: Resolver
  excecoes?: readonly string[]
  proibidos?: readonly string[]
  fetch?: (url: string, init: RequestInit, enderecos: string[]) => Promise<Response>
  confere?: (url: string) => void
  maxSaltos?: number
}

const REDIRECIONA = new Set([301, 302, 303, 307, 308])
const CABECALHOS_DE_CREDENCIAL = ['authorization', 'cookie', 'proxy-authorization']

export async function buscaSegura(
  url: string,
  init: RequestInit = {},
  o: OpcoesRede = {},
): Promise<Response> {
  const busca = o.fetch ?? fetchFixado
  const resolver = o.resolver ?? resolverDoSistema
  let atual = url
  let pedido: RequestInit = { ...init, redirect: 'manual' }
  for (let salto = 0; ; salto++) {
    o.confere?.(atual)
    const d = await conferirDestino(atual, resolver, o.excecoes, o.proibidos)
    if (!d.ok) throw new Error(d.motivo)
    const r = await busca(atual, pedido, d.enderecos)
    const destino = r.headers.get('location')
    if (!REDIRECIONA.has(r.status) || !destino) return r
    if (salto >= (o.maxSaltos ?? 5)) throw new Error('Redirecionamentos demais.')
    await r.body?.cancel().catch(() => {})
    const antes = new URL(atual)
    atual = new URL(destino, atual).toString()
    if (new URL(atual).origin !== antes.origin && pedido.headers) {
      const h = new Headers(pedido.headers)
      for (const n of CABECALHOS_DE_CREDENCIAL) h.delete(n)
      pedido = { ...pedido, headers: h }
    }
    const metodo = (pedido.method ?? 'GET').toUpperCase()
    if (
      r.status === 303 ||
      ((r.status === 301 || r.status === 302) && metodo !== 'GET' && metodo !== 'HEAD')
    ) {
      const { body: _corpo, ...resto } = pedido
      pedido = { ...resto, method: 'GET' }
    }
  }
}
