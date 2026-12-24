import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { FtsIndex, ftsQuery, HybridIndex, mergeRankings, VectorIndex } from './memoryIndex'

const fresh = () => new FtsIndex(new Database(':memory:'))

test('consultaFts neutraliza operadores e acentos', () => {
  expect(ftsQuery('Café "com" AND leite*')).toBe('"cafe" OR "com" OR "and" OR "leite"')
  expect(ftsQuery('!!!')).toBe('')
})

test('search by text, by agent, accent-insensitive', async () => {
  const i = fresh()
  await i.record({ id: 'a', agenteId: 'x', texto: 'Prefere café sem açúcar' })
  await i.record({ id: 'b', agenteId: 'x', texto: 'Reunião toda sexta às 10h' })
  await i.record({ id: 'c', agenteId: 'y', texto: 'Café com leite' })
  expect((await i.search('x', 'cafe')).map((a) => a.id)).toEqual(['a'])
  expect((await i.search('x', 'SEXTA reunião')).map((a) => a.id)).toEqual(['b'])
  expect(await i.search('x', '')).toEqual([])
})

test('atualiza e remove', async () => {
  const i = fresh()
  await i.record({ id: 'a', agenteId: 'x', texto: 'gosta de chá' })
  await i.record({ id: 'a', agenteId: 'x', texto: 'gosta de suco' })
  expect(await i.search('x', 'chá')).toEqual([])
  expect(await i.search('x', 'suco')).toHaveLength(1)
  await i.remove('a')
  expect(await i.search('x', 'suco')).toEqual([])
})

test('hybrid: without vectors it is text only; with vectors it merges; a vector failure does not bring it down', async () => {
  const sql = new Database(':memory:')
  const txt = new FtsIndex(sql)
  const without = new HybridIndex(txt)
  await without.record({ id: 'a', agenteId: 'x', texto: 'gato preto' })
  expect((await without.search('x', 'gato')).map((a) => a.id)).toEqual(['a'])

  const emb = {
    vectorize: async (t: string) => (t.includes('felino') || t.includes('gato') ? [1, 0] : [0, 1]),
  }
  const using = new HybridIndex(txt, new VectorIndex(emb))
  await using.record({ id: 'b', agenteId: 'x', texto: 'o felino dorme' })
  const ids = (await using.search('x', 'gato')).map((a) => a.id)
  expect(ids).toContain('b')
  expect(ids).toContain('a')

  const broken = new HybridIndex(
    txt,
    new VectorIndex({ vectorize: async () => Promise.reject(new Error('x')) }),
  )
  expect((await broken.search('x', 'gato')).map((a) => a.id)).toEqual(['a'])
})

test('fundeRankings rewards what appears in both lists', () => {
  const r = mergeRankings([
    [
      { id: 'a', pontos: 1 },
      { id: 'b', pontos: 1 },
    ],
    [{ id: 'b', pontos: 1 }],
  ])
  expect(r[0]?.id).toBe('b')
})
