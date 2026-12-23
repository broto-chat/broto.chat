import type { Database } from 'bun:sqlite'

export interface ItemIndice {
  id: string
  agenteId: string
  texto: string
}

export interface Achado {
  id: string
  pontos: number
}

export interface IndiceMemoria {
  grava(item: ItemIndice): Promise<void>
  remove(id: string): Promise<void>
  busca(agenteId: string, consulta: string, limite?: number): Promise<Achado[]>
}

export interface Embeddings {
  vetoriza(texto: string): Promise<number[]>
}

export function consultaFts(texto: string): string {
  const palavras = texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
  if (!palavras) return ''
  return [...new Set(palavras)].map((p) => `"${p}"`).join(' OR ')
}

export class IndiceFts implements IndiceMemoria {
  constructor(private sql: Database) {
    sql.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS memories_search USING fts5(
      id UNINDEXED, agent_id UNINDEXED, text,
      tokenize = 'unicode61 remove_diacritics 2'
    )`)
  }

  async grava(item: ItemIndice) {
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

  async busca(agenteId: string, consulta: string, limite = 10): Promise<Achado[]> {
    const q = consultaFts(consulta)
    if (!q) return []
    const linhas = this.sql
      .query(
        'SELECT id, bm25(memories_search) AS custo FROM memories_search WHERE memories_search MATCH ? AND agent_id = ? ORDER BY custo LIMIT ?',
      )
      .all(q, agenteId, limite) as { id: string; custo: number }[]
    return linhas.map((l) => ({ id: l.id, pontos: -l.custo }))
  }
}

export const cosseno = (a: number[], b: number[]) => {
  let p = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    p += (a[i] as number) * (b[i] as number)
    na += (a[i] as number) ** 2
    nb += (b[i] as number) ** 2
  }
  return na && nb ? p / Math.sqrt(na * nb) : 0
}

export class IndiceVetores implements IndiceMemoria {
  private itens = new Map<string, { agenteId: string; v: number[] }>()
  constructor(private emb: Embeddings) {}

  async grava(item: ItemIndice) {
    this.itens.set(item.id, { agenteId: item.agenteId, v: await this.emb.vetoriza(item.texto) })
  }
  async remove(id: string) {
    this.itens.delete(id)
  }
  async busca(agenteId: string, consulta: string, limite = 10) {
    const q = await this.emb.vetoriza(consulta)
    return [...this.itens.entries()]
      .filter(([, x]) => x.agenteId === agenteId && x.v.length === q.length)
      .map(([id, x]) => ({ id, pontos: cosseno(q, x.v) }))
      .filter((a) => a.pontos > 0)
      .sort((a, b) => b.pontos - a.pontos)
      .slice(0, limite)
  }
}

export function fundeRankings(listas: Achado[][], limite = 10, k = 60): Achado[] {
  const soma = new Map<string, number>()
  for (const lista of listas) {
    for (const [i, a] of lista.entries()) soma.set(a.id, (soma.get(a.id) ?? 0) + 1 / (k + i + 1))
  }
  return [...soma.entries()]
    .map(([id, pontos]) => ({ id, pontos }))
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, limite)
}

export class IndiceHibrido implements IndiceMemoria {
  constructor(
    private texto: IndiceMemoria,
    private vetores: IndiceMemoria | null = null,
  ) {}

  async grava(item: ItemIndice) {
    await this.texto.grava(item)
    await this.vetores?.grava(item).catch(() => {})
  }
  async remove(id: string) {
    await this.texto.remove(id)
    await this.vetores?.remove(id).catch(() => {})
  }
  async busca(agenteId: string, consulta: string, limite = 10) {
    const t = await this.texto.busca(agenteId, consulta, limite * 2)
    if (!this.vetores) return t.slice(0, limite)
    const v = await this.vetores.busca(agenteId, consulta, limite * 2).catch(() => [])
    return fundeRankings([t, v], limite)
  }
}
