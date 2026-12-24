import { expect, test } from 'bun:test'
import { afterOf, extractiveSummary, window } from './memory'

const l = (i: number, text = `m${i}`) => ({ id: String(i), em: i, autor: 'Ana', texto: text })

test('window: respects the budget and keeps a minimum', () => {
  const lines = Array.from({ length: 50 }, (_, i) => l(i, 'x'.repeat(1000)))
  const { recentes, deFora } = window(lines, 5000)
  expect(recentes.at(-1)?.id).toBe('49')
  expect(recentes.length).toBe(6)
  expect(deFora).toBe(44)
  expect(window(lines.slice(0, 3), 10).recentes).toHaveLength(3)
})

test('a summary without AI keeps more of what has a decision and cuts from the start', () => {
  const r = extractiveSummary('Antes: nada', [
    l(1, `ok ${'a'.repeat(300)}`),
    l(2, `Combinado: prazo até sexta ${'b'.repeat(300)}`),
  ])
  expect(r.startsWith('Antes: nada')).toBe(true)
  expect(r.split('\n')[1]?.length).toBeLessThan(160)
  expect(r.split('\n')[2]?.length).toBeGreaterThan(300)
  expect(
    extractiveSummary(
      '',
      Array.from({ length: 200 }, (_, i) => l(i, 'y'.repeat(100))),
      1000,
    ).length,
  ).toBeLessThanOrEqual(1001)
})

test('afterOf cuts by id, even with a repeated time', () => {
  const lines = [l(1), { ...l(2), em: 5 }, { ...l(3), em: 5 }, l(6)]
  expect(afterOf(lines, { ateId: '2', ateEm: 5 }).map((x) => x.id)).toEqual(['3', '6'])
  expect(afterOf(lines, { ateId: 'sumiu', ateEm: 5 }).map((x) => x.id)).toEqual(['6'])
  expect(afterOf(lines, null)).toHaveLength(4)
})
