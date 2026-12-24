import { expect, test } from 'bun:test'
import { readCuration } from '../../curation'
import { AGENT, memories, questions } from './conjunto'
import { buildIndex, measure, textReport, withoutResponse } from './evaluation'

test('the set has at least 40 cases, with a swapped fact and with no answer', () => {
  expect(questions.length + memories.length).toBeGreaterThanOrEqual(40)
  expect(questions.filter((p) => p.idVelho).length).toBeGreaterThanOrEqual(5)
  expect(withoutResponse().length).toBeGreaterThanOrEqual(5)
  const ids = memories.map((l) => l.id)
  for (const p of questions) {
    if (p.esperado) expect(ids).toContain(p.esperado)
    if (p.idVelho) expect(ids.indexOf(p.idVelho)).toBeLessThan(ids.indexOf(p.esperado as string))
  }
})

test('busca de texto: linha de base de acerto', async () => {
  const r = await measure('texto')
  console.log(`\n${await textReport()}`)
  expect(r.entreCinco / r.total).toBeGreaterThanOrEqual(0.8)
  expect(r.topo / r.total).toBeGreaterThanOrEqual(0.6)
})

test('hybrid search (fake vectors) is no worse than text among the top 5', async () => {
  const t = await measure('texto')
  const h = await measure('hibrido')
  expect(h.entreCinco).toBeGreaterThanOrEqual(t.entreCinco - 1)
})

test('swapped fact: the new memory appears among the top 5', async () => {
  const index = await buildIndex('texto')
  for (const p of questions.filter((x) => x.idVelho)) {
    const ids = (await index.search(AGENT, p.consulta, 5)).map((a) => a.id)
    expect(ids).toContain(p.esperado as string)
  }
})

test('question with no answer: score baseline (there is no cutoff yet, #676)', async () => {
  const index = await buildIndex('texto')
  const top = async (query: string) => (await index.search(AGENT, query, 1))[0]?.pontos ?? 0
  const without = await Promise.all(withoutResponse().map((p) => top(p.consulta)))
  const using = await Promise.all(questions.filter((p) => p.esperado).map((p) => top(p.consulta)))
  const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
  console.log(
    `pontos do topo: com resposta ${media(using).toFixed(2)}, sem resposta ${media(without).toFixed(2)}`,
  )
  // palavras de ligação ("de", "o") fazem a busca de texto sempre trazer algo; o corte vem depois
  expect(media(without)).toBeLessThan(media(using))
})

test('curation never removes what the answer itself merged', () => {
  const r = readCuration('{"juntar":[{"de":[1,2],"texto":"x"}],"remover":[2,3]}', 5)
  expect(r.remover).toEqual([3])
  expect(readCuration('{"remover":[9,0,"a"]}', 5).remover).toEqual([])
})
