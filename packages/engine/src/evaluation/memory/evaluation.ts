import { Database } from 'bun:sqlite'
import {
  type Embeddings,
  FtsIndex,
  HybridIndex,
  type MemoryIndexFinding,
  VectorIndex,
} from '../../memoryIndex'
import { AGENT, memories, type Question, questions } from './conjunto'

export const fakeEmbeddings: Embeddings = {
  async vectorize(text) {
    const v = new Array<number>(64).fill(0)
    const words =
      text
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? []
    for (const p of words) {
      let h = 0
      for (const c of p) h = (h * 31 + c.charCodeAt(0)) % 64
      v[h] = (v[h] ?? 0) + 1
    }
    return v
  },
}

export async function buildIndex(type: 'texto' | 'hibrido') {
  const txt = new FtsIndex(new Database(':memory:'))
  const index = new HybridIndex(txt, type === 'hibrido' ? new VectorIndex(fakeEmbeddings) : null)
  for (const l of memories) await index.record({ id: l.id, agenteId: AGENT, texto: l.texto })
  return index
}

export interface Report {
  topo: number
  entreCinco: number
  novoAcimaDoVelho: number
  trocados: number
  total: number
}

const answerable = (p: Question[]) => p.filter((x) => x.esperado !== null)

export async function measure(type: 'texto' | 'hibrido'): Promise<Report> {
  const index = await buildIndex(type)
  const r: Report = { topo: 0, entreCinco: 0, novoAcimaDoVelho: 0, trocados: 0, total: 0 }
  for (const p of answerable(questions)) {
    const findings: MemoryIndexFinding[] = await index.search(AGENT, p.consulta, 5)
    const ids = findings.map((a) => a.id)
    r.total++
    if (ids[0] === p.esperado) r.topo++
    if (p.esperado && ids.includes(p.esperado)) r.entreCinco++
    if (p.idVelho) {
      r.trocados++
      const fresh = ids.indexOf(p.esperado as string)
      const old = ids.indexOf(p.idVelho)
      if (fresh >= 0 && (old < 0 || fresh < old)) r.novoAcimaDoVelho++
    }
  }
  return r
}

export const withoutResponse = () => questions.filter((p) => p.esperado === null)

export async function textReport() {
  const lines = ['tipo     topo  entre5  novo>velho']
  for (const t of ['texto', 'hibrido'] as const) {
    const r = await measure(t)
    lines.push(
      `${t.padEnd(8)} ${r.topo}/${r.total}  ${r.entreCinco}/${r.total}  ${r.novoAcimaDoVelho}/${r.trocados}`,
    )
  }
  return lines.join('\n')
}
