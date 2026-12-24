import { expect, test } from 'bun:test'
import { arrowForFocar } from './orderFocus'

test('o foco fica na mesma seta quando ela continua ligada', () => {
  expect(arrowForFocar(1, 3, -1)).toBe(-1)
  expect(arrowForFocar(1, 3, 1)).toBe(1)
})

test('na ponta da lista, o foco vai para a outra seta', () => {
  expect(arrowForFocar(0, 2, -1)).toBe(1)
  expect(arrowForFocar(1, 2, 1)).toBe(-1)
})
