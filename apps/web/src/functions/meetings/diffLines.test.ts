import { expect, test } from 'bun:test'
import { diffLines } from './diffLines'

test('the diff says what stayed, left and came in, in order', () => {
  expect(diffLines('a\nb\nc', 'a\nc\nd')).toEqual([
    { tipo: 'igual', texto: 'a' },
    { tipo: 'saiu', texto: 'b' },
    { tipo: 'igual', texto: 'c' },
    { tipo: 'entrou', texto: 'd' },
  ])
  expect(diffLines('x', 'x').every((l) => l.tipo === 'igual')).toBe(true)
})
