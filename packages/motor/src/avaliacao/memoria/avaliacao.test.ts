import { expect, test } from 'bun:test'
import { leCuradoria } from '../../curadoria'
import { indexa, mede, relatorioTexto, semResposta } from './avaliacao'
import { AGENTE, lembrancas, perguntas } from './conjunto'

test('the set has at least 40 cases, with a swapped fact and with no answer', () => {
  expect(perguntas.length + lembrancas.length).toBeGreaterThanOrEqual(40)
  expect(perguntas.filter((p) => p.idVelho).length).toBeGreaterThanOrEqual(5)
  expect(semResposta().length).toBeGreaterThanOrEqual(5)
  const ids = lembrancas.map((l) => l.id)
  for (const p of perguntas) {
    if (p.esperado) expect(ids).toContain(p.esperado)
    if (p.idVelho) expect(ids.indexOf(p.idVelho)).toBeLessThan(ids.indexOf(p.esperado as string))
  }
})

test('busca de texto: linha de base de acerto', async () => {
  const r = await mede('texto')
  console.log(`\n${await relatorioTexto()}`)
  expect(r.entreCinco / r.total).toBeGreaterThanOrEqual(0.8)
  expect(r.topo / r.total).toBeGreaterThanOrEqual(0.6)
})

test('hybrid search (fake vectors) is no worse than text among the top 5', async () => {
  const t = await mede('texto')
  const h = await mede('hibrido')
  expect(h.entreCinco).toBeGreaterThanOrEqual(t.entreCinco - 1)
})

test('swapped fact: the new memory appears among the top 5', async () => {
  const indice = await indexa('texto')
  for (const p of perguntas.filter((x) => x.idVelho)) {
    const ids = (await indice.busca(AGENTE, p.consulta, 5)).map((a) => a.id)
    expect(ids).toContain(p.esperado as string)
  }
})

test('question with no answer: score baseline (there is no cutoff yet, #676)', async () => {
  const indice = await indexa('texto')
  const topo = async (consulta: string) => (await indice.busca(AGENTE, consulta, 1))[0]?.pontos ?? 0
  const sem = await Promise.all(semResposta().map((p) => topo(p.consulta)))
  const com = await Promise.all(perguntas.filter((p) => p.esperado).map((p) => topo(p.consulta)))
  const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
  console.log(`pontos do topo: com resposta ${media(com).toFixed(2)}, sem resposta ${media(sem).toFixed(2)}`)
  // palavras de ligação ("de", "o") fazem a busca de texto sempre trazer algo; o corte vem depois
  expect(media(sem)).toBeLessThan(media(com))
})

test('curation never removes what the answer itself merged', () => {
  const r = leCuradoria('{"juntar":[{"de":[1,2],"texto":"x"}],"remover":[2,3]}', 5)
  expect(r.remover).toEqual([3])
  expect(leCuradoria('{"remover":[9,0,"a"]}', 5).remover).toEqual([])
})
