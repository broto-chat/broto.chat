import { buscaSegura, type OpcoesRede } from './destinoSeguro'

export interface Achado {
  titulo: string
  url: string
  trecho: string
}

export interface OpcoesBusca {
  braveKey?: string | undefined
  searxngUrl?: string | undefined
  rede: OpcoesRede
  sinal?: AbortSignal | undefined
  limite?: number
}

const ENTIDADES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  '#39': "'",
  '#x27': "'",
}
const textoDe = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (s, e: string) => {
      if (ENTIDADES[e.toLowerCase()]) return ENTIDADES[e.toLowerCase()] as string
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1))
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : s
      }
      return s
    })
    .replace(/\s+/g, ' ')
    .trim()

export function lePaginaDuckDuckGo(html: string): Achado[] {
  const r: Achado[] = []
  const blocos = html.split(/<div[^>]+class="[^"]*\bresult\b[^"]*"/i).slice(1)
  for (const b of blocos) {
    if (/result--ad\b/.test(b.slice(0, 200))) continue
    const a = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(b)
    if (!a) continue
    let url = (a[1] as string).replace(/&amp;/g, '&')
    const saida = /[?&]uddg=([^&]+)/.exec(url)
    if (saida) url = decodeURIComponent(saida[1] as string)
    if (url.startsWith('//')) url = `https:${url}`
    if (!/^https?:\/\//.test(url) || /duckduckgo\.com\/y\.js/.test(url)) continue
    const t = /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(b)
    r.push({ titulo: textoDe(a[2] as string), url, trecho: t ? textoDe(t[1] as string) : '' })
  }
  return r
}

async function json<T>(url: string, init: RequestInit, rede: OpcoesRede): Promise<T> {
  const r = await buscaSegura(url, init, rede)
  if (!r.ok) throw new Error(`${new URL(url).hostname} respondeu ${r.status}`)
  return (await r.json()) as T
}

export async function buscaNaWeb(
  consulta: string,
  o: OpcoesBusca,
): Promise<{ motor: string; achados: Achado[] }> {
  const limite = Math.max(1, Math.min(o.limite ?? 8, 10))
  const q = encodeURIComponent(consulta)
  const init = (extra: Record<string, string> = {}): RequestInit => ({
    headers: {
      'user-agent': 'Mozilla/5.0 (broto.chat)',
      'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
      ...extra,
    },
    signal: o.sinal ? AbortSignal.any([o.sinal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  })
  const tentativas: { motor: string; faz: () => Promise<Achado[]> }[] = []
  if (o.braveKey) {
    const chave = o.braveKey
    tentativas.push({
      motor: 'Brave',
      faz: async () => {
        const j = await json<{ web?: { results?: { title: string; url: string; description?: string }[] } }>(
          `https://api.search.brave.com/res/v1/web/search?q=${q}&count=${limite}`,
          init({ accept: 'application/json', 'x-subscription-token': chave }),
          o.rede,
        )
        return (j.web?.results ?? []).map((x) => ({
          titulo: textoDe(x.title),
          url: x.url,
          trecho: textoDe(x.description ?? ''),
        }))
      },
    })
  }
  if (o.searxngUrl) {
    const base = o.searxngUrl.replace(/\/+$/, '')
    const host = new URL(base).host
    const rede = { ...o.rede, excecoes: [...(o.rede.excecoes ?? []), host] }
    tentativas.push({
      motor: 'SearXNG',
      faz: async () => {
        const j = await json<{ results?: { title: string; url: string; content?: string }[] }>(
          `${base}/search?q=${q}&format=json`,
          init({ accept: 'application/json' }),
          rede,
        )
        return (j.results ?? []).map((x) => ({
          titulo: textoDe(x.title),
          url: x.url,
          trecho: textoDe(x.content ?? ''),
        }))
      },
    })
  }
  tentativas.push({
    motor: 'DuckDuckGo',
    faz: async () => {
      const r = await buscaSegura(`https://html.duckduckgo.com/html/?q=${q}`, init(), o.rede)
      if (!r.ok) throw new Error(`DuckDuckGo respondeu ${r.status}`)
      return lePaginaDuckDuckGo(await r.text())
    },
  })
  const erros: string[] = []
  for (const t of tentativas) {
    try {
      const vistos = new Set<string>()
      const achados = (await t.faz())
        .filter((a) => a.titulo && /^https?:\/\//.test(a.url) && !vistos.has(a.url) && vistos.add(a.url))
        .slice(0, limite)
      return { motor: t.motor, achados }
    } catch (e) {
      if (o.sinal?.aborted) throw e
      erros.push(`${t.motor}: ${(e as Error).message}`)
    }
  }
  throw new Error(`a busca falhou (${erros.join('; ')})`)
}

const ASSINATURAS: [string, (b: Uint8Array) => boolean][] = [
  ['png', (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ['jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['gif', (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46],
  [
    'webp',
    (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45,
  ],
]

export const formatoDaImagem = (b: Uint8Array) => ASSINATURAS.find(([, f]) => f(b))?.[0] ?? null

export async function baixaImagem(url: string, rede: OpcoesRede, sinal?: AbortSignal) {
  if (!url.startsWith('https://')) throw new Error('https addresses only')
  const r = await buscaSegura(
    url,
    {
      headers: { 'user-agent': 'Mozilla/5.0 (broto.chat)', accept: 'image/*' },
      signal: sinal ? AbortSignal.any([sinal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
    },
    rede,
  )
  if (!r.ok) throw new Error(`o site respondeu ${r.status}`)
  const tamanho = Number(r.headers.get('content-length') ?? 0)
  if (tamanho > 8 * 1024 * 1024) throw new Error('imagem maior que 8 MB')
  const dados = new Uint8Array(await r.arrayBuffer())
  if (dados.length > 8 * 1024 * 1024) throw new Error('imagem maior que 8 MB')
  const formato = formatoDaImagem(dados)
  if (!formato) throw new Error('the address is not an image (PNG, JPEG, WebP or GIF)')
  return { dados, formato }
}
