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

export function ipVersion(text: string): 0 | 4 | 6 {
  const v4 = /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/
  if (v4.test(text)) return 4
  if (!text.includes(':') || !/^[0-9a-f:.]+$/i.test(text)) return 0
  if (text.split('::').length > 2) return 0
  const dotted = text.match(/[^:]*\.[^:]*$/)?.[0]
  if (dotted !== undefined && !v4.test(dotted)) return 0
  const plain = dotted === undefined ? text : `${text.slice(0, -dotted.length)}0:0`
  if (plain.split(':').some((g) => g.length > 4)) return 0
  return expandV6(plain) ? 6 : 0
}

const METADATA_V6 = 'fd00:ec2::254'

export function metadataAddress(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').split('%')[0] ?? ''
  const version = ipVersion(clean)
  if (version === 4) return clean.startsWith('169.254.') || clean === '100.100.100.200'
  if (version !== 6) return false
  const g = expandV6(clean)
  if (!g) return false
  if (((g[0] ?? 0) & 0xffc0) === 0xfe80) return true
  if (g.join() === expandV6(METADATA_V6)?.join()) return true
  const embedded = g.slice(0, 5).every((x) => x === 0) || (g[0] === 0x64 && g[1] === 0xff9b)
  const [high = 0, low = 0] = g[0] === 0x2002 ? g.slice(1, 3) : g.slice(6)
  if (!embedded && g[0] !== 0x2002) return false
  return metadataAddress(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`)
}

export function networkException(entry: string): string | null {
  const text = entry.trim().toLowerCase()
  if (!text || /[\s/?#@*\\]/.test(text)) return null
  let u: URL
  try {
    u = new URL(`http://${ipVersion(text) === 6 ? `[${text}]` : text}`)
  } catch {
    return null
  }
  const host = u.hostname.replace(/^\[|\]$/g, '')
  const port = text.match(/(?:\]|^[^:]*):(\d+)$/)?.[1]
  if (!host || metadataAddress(host)) return null
  return port ? `${host}:${Number(port)}` : host
}

export function pastedException(text: string): string | null {
  const [address = ''] = text
    .trim()
    .replace(/^https?:\/\//i, '')
    .split(/[/?#]/, 1)
  return /:\/\/|^[a-z][a-z0-9+.-]*:$/i.test(address) || !networkException(address)
    ? null
    : address.toLowerCase()
}

export function privateAddress(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '')
  const type = ipVersion(clean.split('%')[0] ?? '')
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
  const withPort = `${host}:${u.port || (u.protocol === 'https:' ? 443 : 80)}`
  const inIn = (list: readonly string[], x: string) => list.some((e) => e.toLowerCase() === x)
  const ownServerPort = inIn(forbidden, withPort)
  if (ownServerPort && !inIn(exceptions, withPort)) {
    return {
      ok: false,
      motivo: `${withPort} is the broto server itself. Add ${withPort} to the exceptions list to allow it.`,
    }
  }
  const excepted = inIn(exceptions, host) || inIn(exceptions, withPort)
  let addresses: string[]
  if (ipVersion(host)) {
    addresses = [host]
  } else {
    try {
      addresses = await resolve(host)
    } catch {
      return { ok: false, motivo: 'Could not resolve the address.' }
    }
  }
  if (addresses.length === 0) return { ok: false, motivo: 'Could not resolve the address.' }
  if (addresses.some(metadataAddress)) {
    return {
      ok: false,
      motivo: `${host} points to the internal network (link-local or cloud metadata). It is never allowed.`,
    }
  }
  if (!excepted && addresses.some(privateAddress)) {
    return {
      ok: false,
      motivo: `${host} points to the internal network. Ask for an exception in the workspace.`,
    }
  }
  return { ok: true, enderecos: addresses }
}
