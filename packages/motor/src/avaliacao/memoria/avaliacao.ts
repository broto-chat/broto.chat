import { Database } from 'bun:sqlite'
import { type Achado, type Embeddings, IndiceFts, IndiceHibrido, IndiceVetores } from '../../indiceMemoria'
import { AGENTE, lembrancas, type Pergunta, perguntas } from './conjunto'

export const embeddingsFalsos: Embeddings = {
  async vetoriza(texto) {
    const v = new Array<number>(64).fill(0)
    const palavras =
      texto
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? []
    for (const p of palavras) {
      let h = 0
      for (const c of p) h = (h * 31 + c.charCodeAt(0)) % 64
      v[h] = (v[h] ?? 0) + 1
    }
    return v
  },
}

export async function indexa(tipo: 'texto' | 'hibrido') {
  const txt = new IndiceFts(new Database(':memory:'))
  const indice = new IndiceHibrido(txt, tipo === 'hibrido' ? new IndiceVetores(embeddingsFalsos) : null)
  for (const l of lembrancas) await indice.grava({ id: l.id, agenteId: AGENTE, texto: l.texto })
  return indice
}

export interface Relatorio {
  topo: number
  entreCinco: number
  novoAcimaDoVelho: number
  trocados: number
  total: number
}

const respondiveis = (p: Pergunta[]) => p.filter((x) => x.esperado !== null)

export async function mede(tipo: 'texto' | 'hibrido'): Promise<Relatorio> {
  const indice = await indexa(tipo)
  const r: Relatorio = { topo: 0, entreCinco: 0, novoAcimaDoVelho: 0, trocados: 0, total: 0 }
  for (const p of respondiveis(perguntas)) {
    const achados: Achado[] = await indice.busca(AGENTE, p.consulta, 5)
    const ids = achados.map((a) => a.id)
    r.total++
    if (ids[0] === p.esperado) r.topo++
    if (p.esperado && ids.includes(p.esperado)) r.entreCinco++
    if (p.idVelho) {
      r.trocados++
      const novo = ids.indexOf(p.esperado as string)
      const velho = ids.indexOf(p.idVelho)
      if (novo >= 0 && (velho < 0 || novo < velho)) r.novoAcimaDoVelho++
    }
  }
  return r
}

export const semResposta = () => perguntas.filter((p) => p.esperado === null)

export async function relatorioTexto() {
  const linhas = ['tipo     topo  entre5  novo>velho']
  for (const t of ['texto', 'hibrido'] as const) {
    const r = await mede(t)
    linhas.push(
      `${t.padEnd(8)} ${r.topo}/${r.total}  ${r.entreCinco}/${r.total}  ${r.novoAcimaDoVelho}/${r.trocados}`,
    )
  }
  return linhas.join('\n')
}
