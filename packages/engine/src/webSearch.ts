import { type NetworkOptions, safeSearch } from './safeDestination'

export interface WebSearchFinding {
  titulo: string
  url: string
  trecho: string
}

export interface SearchOptions {
  braveKey?: string | undefined
  searxngUrl?: string | undefined
  rede: NetworkOptions
  sinal?: AbortSignal | undefined
  limite?: number
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  '#39': "'",
  '#x27': "'",
}
const withoutTags = (html: string) => {
  let text = html
  for (let i = 0; i < 8; i++) {
    const next = text.replace(/<[^>]+>/g, '')
    if (next === text) break
    text = next
  }
  return text
}

const textOf = (html: string) =>
  withoutTags(html)
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (s, e: string) => {
      if (ENTITIES[e.toLowerCase()]) return ENTITIES[e.toLowerCase()] as string
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1))
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : s
      }
      return s
    })
    .replace(/\s+/g, ' ')
    .trim()

export function readDuckDuckGoPage(html: string): WebSearchFinding[] {
  const r: WebSearchFinding[] = []
  const blocks = html.split(/<div[^>]+class="[^"]*\bresult\b[^"]*"/i).slice(1)
  for (const b of blocks) {
    if (/result--ad\b/.test(b.slice(0, 200))) continue
    const a = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(b)
    if (!a) continue
    let url = (a[1] as string).replace(/&amp;/g, '&')
    const output = /[?&]uddg=([^&]+)/.exec(url)
    if (output) url = decodeURIComponent(output[1] as string)
    if (url.startsWith('//')) url = `https:${url}`
    if (!/^https?:\/\//.test(url) || /duckduckgo\.com\/y\.js/.test(url)) continue
    const t = /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(b)
    r.push({ titulo: textOf(a[2] as string), url, trecho: t ? textOf(t[1] as string) : '' })
  }
  return r
}

async function json<T>(url: string, init: RequestInit, network: NetworkOptions): Promise<T> {
  const r = await safeSearch(url, init, network)
  if (!r.ok) throw new Error(`${new URL(url).hostname} respondeu ${r.status}`)
  return (await r.json()) as T
}

export async function webSearch(
  query: string,
  o: SearchOptions,
): Promise<{ motor: string; achados: WebSearchFinding[] }> {
  const limit = Math.max(1, Math.min(o.limite ?? 8, 10))
  const q = encodeURIComponent(query)
  const init = (extra: Record<string, string> = {}): RequestInit => ({
    headers: {
      'user-agent': 'Mozilla/5.0 (broto.chat)',
      'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
      ...extra,
    },
    signal: o.sinal ? AbortSignal.any([o.sinal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  })
  const attempts: { motor: string; faz: () => Promise<WebSearchFinding[]> }[] = []
  if (o.braveKey) {
    const key = o.braveKey
    attempts.push({
      motor: 'Brave',
      faz: async () => {
        const j = await json<{ web?: { results?: { title: string; url: string; description?: string }[] } }>(
          `https://api.search.brave.com/res/v1/web/search?q=${q}&count=${limit}`,
          init({ accept: 'application/json', 'x-subscription-token': key }),
          o.rede,
        )
        return (j.web?.results ?? []).map((x) => ({
          titulo: textOf(x.title),
          url: x.url,
          trecho: textOf(x.description ?? ''),
        }))
      },
    })
  }
  if (o.searxngUrl) {
    const base = o.searxngUrl.replace(/\/+$/, '')
    const host = new URL(base).host
    const network = { ...o.rede, excecoes: [...(o.rede.excecoes ?? []), host] }
    attempts.push({
      motor: 'SearXNG',
      faz: async () => {
        const j = await json<{ results?: { title: string; url: string; content?: string }[] }>(
          `${base}/search?q=${q}&format=json`,
          init({ accept: 'application/json' }),
          network,
        )
        return (j.results ?? []).map((x) => ({
          titulo: textOf(x.title),
          url: x.url,
          trecho: textOf(x.content ?? ''),
        }))
      },
    })
  }
  attempts.push({
    motor: 'DuckDuckGo',
    faz: async () => {
      const r = await safeSearch(`https://html.duckduckgo.com/html/?q=${q}`, init(), o.rede)
      if (!r.ok) throw new Error(`DuckDuckGo respondeu ${r.status}`)
      return readDuckDuckGoPage(await r.text())
    },
  })
  const errors: string[] = []
  for (const t of attempts) {
    try {
      const seen = new Set<string>()
      const findings = (await t.faz())
        .filter((a) => a.titulo && /^https?:\/\//.test(a.url) && !seen.has(a.url) && seen.add(a.url))
        .slice(0, limit)
      return { motor: t.motor, achados: findings }
    } catch (e) {
      if (o.sinal?.aborted) throw e
      errors.push(`${t.motor}: ${(e as Error).message}`)
    }
  }
  throw new Error(`a busca falhou (${errors.join('; ')})`)
}

const SIGNATURES: [string, (b: Uint8Array) => boolean][] = [
  ['png', (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ['jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['gif', (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46],
  [
    'webp',
    (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45,
  ],
]

export const imageFormat = (b: Uint8Array) => SIGNATURES.find(([, f]) => f(b))?.[0] ?? null

export async function downloadImage(url: string, network: NetworkOptions, signal?: AbortSignal) {
  if (!url.startsWith('https://')) throw new Error('https addresses only')
  const r = await safeSearch(
    url,
    {
      headers: { 'user-agent': 'Mozilla/5.0 (broto.chat)', accept: 'image/*' },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
    },
    network,
  )
  if (!r.ok) throw new Error(`o site respondeu ${r.status}`)
  const size = Number(r.headers.get('content-length') ?? 0)
  if (size > 8 * 1024 * 1024) throw new Error('imagem maior que 8 MB')
  const data = new Uint8Array(await r.arrayBuffer())
  if (data.length > 8 * 1024 * 1024) throw new Error('imagem maior que 8 MB')
  const format = imageFormat(data)
  if (!format) throw new Error('the address is not an image (PNG, JPEG, WebP or GIF)')
  return { dados: data, formato: format }
}
