import { buscaSegura, type OpcoesRede } from '@broto/engine'

export interface LinkPreview {
  url: string
  site: string
  titulo: string
  descricao?: string
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function decode(t: string) {
  return t
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (s, e: string) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1))
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : s
      }
      return ENTITIES[e.toLowerCase()] ?? s
    })
    .replace(/\s+/g, ' ')
    .trim()
}

const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t)

export function extractPreview(html: string, url: string): LinkPreview | null {
  const head = html.slice(0, 200_000).split(/<\/head>/i)[0] ?? ''
  const metas = new Map<string, string>()
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (n: string) =>
      tag
        .match(new RegExp(`\\b${n}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
        ?.slice(2)
        .find((x) => x !== undefined)
    const key = (attr('property') ?? attr('name'))?.toLowerCase()
    const value = attr('content')
    if (key && value !== undefined && !metas.has(key)) metas.set(key, decode(value))
  }
  const title =
    metas.get('og:title') ||
    metas.get('twitter:title') ||
    decode(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')
  if (!title) return null
  const description =
    metas.get('og:description') || metas.get('twitter:description') || metas.get('description')
  const host = new URL(url).hostname.replace(/^www\./, '')
  return {
    url,
    site: cut(metas.get('og:site_name') || host, 60),
    titulo: cut(title, 140),
    ...(description ? { descricao: cut(description, 240) } : {}),
  }
}

const BYTES_LIMIT = 512 * 1024
const VALIDITY_MS = 6 * 3600_000
const FAILURE_VALIDITY_MS = 15 * 60_000
const MAX_IN_CACHE = 500

export class LinkPreviews {
  private cache = new Map<string, { previa: LinkPreview | null; ate: number }>()
  private andamento = new Map<string, Promise<LinkPreview | null>>()

  constructor(
    private rede: OpcoesRede = {},
    private agora: () => number = Date.now,
  ) {}

  async preview(address: string): Promise<LinkPreview | null> {
    let url: URL
    try {
      url = new URL(address)
    } catch {
      return null
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (url.username || url.password) return null
    url.hash = ''
    const key = url.toString()
    const saved = this.cache.get(key)
    if (saved && saved.ate > this.agora()) return saved.previa
    const at = this.andamento.get(key)
    if (at) return at
    const p = this.search(key)
      .catch(() => null)
      .then((preview) => {
        this.save(key, preview)
        return preview
      })
      .finally(() => this.andamento.delete(key))
    this.andamento.set(key, p)
    return p
  }

  private save(key: string, preview: LinkPreview | null) {
    this.cache.delete(key)
    this.cache.set(key, {
      previa: preview,
      ate: this.agora() + (preview ? VALIDITY_MS : FAILURE_VALIDITY_MS),
    })
    while (this.cache.size > MAX_IN_CACHE) {
      const old = this.cache.keys().next().value
      if (old === undefined) break
      this.cache.delete(old)
    }
  }

  private async search(url: string): Promise<LinkPreview | null> {
    const r = await buscaSegura(
      url,
      {
        headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': 'broto.chat (link preview)' },
        signal: AbortSignal.timeout(5000),
      },
      this.rede,
    )
    if (!r.ok || !/text\/html|application\/xhtml/i.test(r.headers.get('content-type') ?? '')) {
      await r.body?.cancel().catch(() => {})
      return null
    }
    const html = await readUntilHeadEnd(r, BYTES_LIMIT)
    return extractPreview(html, url)
  }
}

async function readUntilHeadEnd(r: Response, limit: number) {
  const reader = r.body?.getReader()
  if (!reader) return ''
  const parts: Uint8Array[] = []
  let total = 0
  while (total < limit) {
    const { done, value } = await reader.read()
    if (done || !value) break
    parts.push(value)
    total += value.length
    if (/<\/head>/i.test(new TextDecoder().decode(value))) break
  }
  await reader.cancel().catch(() => {})
  const everything = new Uint8Array(Math.min(total, limit))
  let i = 0
  for (const p of parts) {
    const piece = p.subarray(0, everything.length - i)
    everything.set(piece, i)
    i += piece.length
    if (i >= everything.length) break
  }
  return new TextDecoder().decode(everything)
}
