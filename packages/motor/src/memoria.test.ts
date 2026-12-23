import { expect, test } from 'bun:test'
import { depoisDo, janela, resumoExtrativo } from './memoria'

const l = (i: number, texto = `m${i}`) => ({ id: String(i), em: i, autor: 'Ana', texto })

test('window: respects the budget and keeps a minimum', () => {
  const linhas = Array.from({ length: 50 }, (_, i) => l(i, 'x'.repeat(1000)))
  const { recentes, deFora } = janela(linhas, 5000)
  expect(recentes.at(-1)?.id).toBe('49')
  expect(recentes.length).toBe(6)
  expect(deFora).toBe(44)
  expect(janela(linhas.slice(0, 3), 10).recentes).toHaveLength(3)
})

test('a summary without AI keeps more of what has a decision and cuts from the start', () => {
  const r = resumoExtrativo('Antes: nada', [
    l(1, `ok ${'a'.repeat(300)}`),
    l(2, `Combinado: prazo até sexta ${'b'.repeat(300)}`),
  ])
  expect(r.startsWith('Antes: nada')).toBe(true)
  expect(r.split('\n')[1]?.length).toBeLessThan(160)
  expect(r.split('\n')[2]?.length).toBeGreaterThan(300)
  expect(
    resumoExtrativo(
      '',
      Array.from({ length: 200 }, (_, i) => l(i, 'y'.repeat(100))),
      1000,
    ).length,
  ).toBeLessThanOrEqual(1001)
})

test('depoisDo cuts by id, even with a repeated time', () => {
  const linhas = [l(1), { ...l(2), em: 5 }, { ...l(3), em: 5 }, l(6)]
  expect(depoisDo(linhas, { ateId: '2', ateEm: 5 }).map((x) => x.id)).toEqual(['3', '6'])
  expect(depoisDo(linhas, { ateId: 'sumiu', ateEm: 5 }).map((x) => x.id)).toEqual(['6'])
  expect(depoisDo(linhas, null)).toHaveLength(4)
})
