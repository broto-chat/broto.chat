import { createHash } from 'node:crypto'
import { cosine, type Embeddings } from './memoryIndex'

export const DEFAULT_EMBEDDING_MODEL = 'nomic-embed-text'
export const MAX_VECTORIZED_BY_SEARCH = 500

export function localAddress(url: string): boolean {
  let host: string
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, '')
  } catch {
    return false
  }
  if (host === 'localhost' || host === '::1' || host.endsWith('.local')) return true
  const m = host.match(/^(\d+)\.(\d+)\.\d+\.\d+$/)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
}

export class EmbeddingsOllama implements Embeddings {
  constructor(
    private url: string,
    private modelo = DEFAULT_EMBEDDING_MODEL,
    private tempoMs = 8000,
    private busca: typeof fetch = fetch,
  ) {}

  async vectorize(text: string): Promise<number[]> {
    const r = await this.busca(`${this.url.replace(/\/$/, '')}/api/embed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: this.modelo, input: text }),
      redirect: 'error',
      signal: AbortSignal.timeout(this.tempoMs),
    })
    if (!r.ok) throw new Error(`embedding ${r.status}`)
    const j = (await r.json()) as { embeddings?: number[][] }
    const v = j.embeddings?.[0]
    if (!Array.isArray(v) || !v.length) throw new Error('embedding vazio')
    return v
  }
}

const hash = (t: string) => createHash('sha1').update(t).digest('hex')

export class VectorMemory {
  private cache = new Map<string, { h: string; v: number[] }>()
  constructor(private emb: Embeddings) {}

  async search(
    memories: { id: string; texto: string }[],
    query: string,
    limit = 12,
  ): Promise<string[] | null> {
    try {
      const q = await this.emb.vectorize(query)
      const active = new Set(memories.map((l) => l.id))
      for (const id of this.cache.keys()) if (!active.has(id)) this.cache.delete(id)
      const points: { id: string; p: number }[] = []
      for (const l of memories.slice(-MAX_VECTORIZED_BY_SEARCH)) {
        const h = hash(l.texto)
        let c = this.cache.get(l.id)
        if (!c || c.h !== h) {
          c = { h, v: await this.emb.vectorize(l.texto) }
          this.cache.set(l.id, c)
        }
        if (c.v.length === q.length) points.push({ id: l.id, p: cosine(q, c.v) })
      }
      return points
        .filter((x) => x.p > 0.3)
        .sort((a, b) => b.p - a.p)
        .slice(0, limit)
        .map((x) => x.id)
    } catch {
      return null
    }
  }
}
