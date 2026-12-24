import type { Database } from 'bun:sqlite'

export interface IndexItem {
  id: string
  agenteId: string
  texto: string
}

export interface MemoryIndexFinding {
  id: string
  pontos: number
}

export interface MemoryIndex {
  record(item: IndexItem): Promise<void>
  remove(id: string): Promise<void>
  search(agentId: string, query: string, limit?: number): Promise<MemoryIndexFinding[]>
}

export interface Embeddings {
  vectorize(text: string): Promise<number[]>
}

export function ftsQuery(text: string): string {
  const words = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
  if (!words) return ''
  return [...new Set(words)].map((p) => `"${p}"`).join(' OR ')
}

export class FtsIndex implements MemoryIndex {
  constructor(private sql: Database) {
    sql.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS memories_search USING fts5(
      id UNINDEXED, agent_id UNINDEXED, text,
      tokenize = 'unicode61 remove_diacritics 2'
    )`)
  }

  async record(item: IndexItem) {
    this.sql.transaction(() => {
      this.sql.query('DELETE FROM memories_search WHERE id = ?').run(item.id)
      this.sql
        .query('INSERT INTO memories_search (id, agent_id, text) VALUES (?, ?, ?)')
        .run(item.id, item.agenteId, item.texto)
    })()
  }

  async remove(id: string) {
    this.sql.query('DELETE FROM memories_search WHERE id = ?').run(id)
  }

  async search(agentId: string, query: string, limit = 10): Promise<MemoryIndexFinding[]> {
    const q = ftsQuery(query)
    if (!q) return []
    const lines = this.sql
      .query(
        'SELECT id, bm25(memories_search) AS custo FROM memories_search WHERE memories_search MATCH ? AND agent_id = ? ORDER BY custo LIMIT ?',
      )
      .all(q, agentId, limit) as { id: string; custo: number }[]
    return lines.map((l) => ({ id: l.id, pontos: -l.custo }))
  }
}

export const cosine = (a: number[], b: number[]) => {
  let p = 0
  let inIn = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    p += (a[i] as number) * (b[i] as number)
    inIn += (a[i] as number) ** 2
    nb += (b[i] as number) ** 2
  }
  return inIn && nb ? p / Math.sqrt(inIn * nb) : 0
}

export class VectorIndex implements MemoryIndex {
  private itens = new Map<string, { agenteId: string; v: number[] }>()
  constructor(private emb: Embeddings) {}

  async record(item: IndexItem) {
    this.itens.set(item.id, { agenteId: item.agenteId, v: await this.emb.vectorize(item.texto) })
  }
  async remove(id: string) {
    this.itens.delete(id)
  }
  async search(agentId: string, query: string, limit = 10) {
    const q = await this.emb.vectorize(query)
    return [...this.itens.entries()]
      .filter(([, x]) => x.agenteId === agentId && x.v.length === q.length)
      .map(([id, x]) => ({ id, pontos: cosine(q, x.v) }))
      .filter((a) => a.pontos > 0)
      .sort((a, b) => b.pontos - a.pontos)
      .slice(0, limit)
  }
}

export function mergeRankings(lists: MemoryIndexFinding[][], limit = 10, k = 60): MemoryIndexFinding[] {
  const sum = new Map<string, number>()
  for (const list of lists) {
    for (const [i, a] of list.entries()) sum.set(a.id, (sum.get(a.id) ?? 0) + 1 / (k + i + 1))
  }
  return [...sum.entries()]
    .map(([id, points]) => ({ id, pontos: points }))
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, limit)
}

export class HybridIndex implements MemoryIndex {
  constructor(
    private texto: MemoryIndex,
    private vetores: MemoryIndex | null = null,
  ) {}

  async record(item: IndexItem) {
    await this.texto.record(item)
    await this.vetores?.record(item).catch(() => {})
  }
  async remove(id: string) {
    await this.texto.remove(id)
    await this.vetores?.remove(id).catch(() => {})
  }
  async search(agentId: string, query: string, limit = 10) {
    const t = await this.texto.search(agentId, query, limit * 2)
    if (!this.vetores) return t.slice(0, limit)
    const v = await this.vetores.search(agentId, query, limit * 2).catch(() => [])
    return mergeRankings([t, v], limit)
  }
}
