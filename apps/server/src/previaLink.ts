import { buscaSegura, type OpcoesRede } from '@broto/motor'

export interface PreviaLink {
  url: string
  site: string
  titulo: string
  descricao?: string
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function decodifica(t: string) {
  return t
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (s, e: string) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1))
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : s
      }
      return ENTIDADES[e.toLowerCase()] ?? s
    })
    .replace(/\s+/g, ' ')
    .trim()
}

const corta = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t)

export function extraiPrevia(html: string, url: string): PreviaLink | null {
  const head = html.slice(0, 200_000).split(/<\/head>/i)[0] ?? ''
  const metas = new Map<string, string>()
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (n: string) =>
      tag
        .match(new RegExp(`\\b${n}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
        ?.slice(2)
        .find((x) => x !== undefined)
    const chave = (attr('property') ?? attr('name'))?.toLowerCase()
    const valor = attr('content')
    if (chave && valor !== undefined && !metas.has(chave)) metas.set(chave, decodifica(valor))
  }
  const titulo =
    metas.get('og:title') ||
    metas.get('twitter:title') ||
    decodifica(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')
  if (!titulo) return null
  const descricao =
    metas.get('og:description') || metas.get('twitter:description') || metas.get('description')
  const host = new URL(url).hostname.replace(/^www\./, '')
  return {
    url,
    site: corta(metas.get('og:site_name') || host, 60),
    titulo: corta(titulo, 140),
    ...(descricao ? { descricao: corta(descricao, 240) } : {}),
  }
}

const LIMITE_BYTES = 512 * 1024
const VALIDADE_MS = 6 * 3600_000
const VALIDADE_FALHA_MS = 15 * 60_000
const MAXIMO_NO_CACHE = 500

export class PreviasDeLink {
  private cache = new Map<string, { previa: PreviaLink | null; ate: number }>()
  private andamento = new Map<string, Promise<PreviaLink | null>>()

  constructor(
    private rede: OpcoesRede = {},
    private agora: () => number = Date.now,
  ) {}

  async previa(endereco: string): Promise<PreviaLink | null> {
    let url: URL
    try {
      url = new URL(endereco)
    } catch {
      return null
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (url.username || url.password) return null
    url.hash = ''
    const chave = url.toString()
    const guardada = this.cache.get(chave)
    if (guardada && guardada.ate > this.agora()) return guardada.previa
    const em = this.andamento.get(chave)
    if (em) return em
    const p = this.busca(chave)
      .catch(() => null)
      .then((previa) => {
        this.guarda(chave, previa)
        return previa
      })
      .finally(() => this.andamento.delete(chave))
    this.andamento.set(chave, p)
    return p
  }

  private guarda(chave: string, previa: PreviaLink | null) {
    this.cache.delete(chave)
    this.cache.set(chave, { previa, ate: this.agora() + (previa ? VALIDADE_MS : VALIDADE_FALHA_MS) })
    while (this.cache.size > MAXIMO_NO_CACHE) {
      const velha = this.cache.keys().next().value
      if (velha === undefined) break
      this.cache.delete(velha)
    }
  }

  private async busca(url: string): Promise<PreviaLink | null> {
    const r = await buscaSegura(
      url,
      {
        headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': 'broto.chat (previa de link)' },
        signal: AbortSignal.timeout(5000),
      },
      this.rede,
    )
    if (!r.ok || !/text\/html|application\/xhtml/i.test(r.headers.get('content-type') ?? '')) {
      await r.body?.cancel().catch(() => {})
      return null
    }
    const html = await leAteOFimDoHead(r, LIMITE_BYTES)
    return extraiPrevia(html, url)
  }
}

async function leAteOFimDoHead(r: Response, limite: number) {
  const leitor = r.body?.getReader()
  if (!leitor) return ''
  const partes: Uint8Array[] = []
  let total = 0
  while (total < limite) {
    const { done, value } = await leitor.read()
    if (done || !value) break
    partes.push(value)
    total += value.length
    if (/<\/head>/i.test(new TextDecoder().decode(value))) break
  }
  await leitor.cancel().catch(() => {})
  const tudo = new Uint8Array(Math.min(total, limite))
  let i = 0
  for (const p of partes) {
    const pedaco = p.subarray(0, tudo.length - i)
    tudo.set(pedaco, i)
    i += pedaco.length
    if (i >= tudo.length) break
  }
  return new TextDecoder().decode(tudo)
}
