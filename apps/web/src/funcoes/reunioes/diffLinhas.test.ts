import { expect, test } from 'bun:test'
import { diffLinhas } from './diffLinhas'

test('the diff says what stayed, left and came in, in order', () => {
  expect(diffLinhas('a\nb\nc', 'a\nc\nd')).toEqual([
    { tipo: 'igual', texto: 'a' },
    { tipo: 'saiu', texto: 'b' },
    { tipo: 'igual', texto: 'c' },
    { tipo: 'entrou', texto: 'd' },
  ])
  expect(diffLinhas('x', 'x').every((l) => l.tipo === 'igual')).toBe(true)
})
