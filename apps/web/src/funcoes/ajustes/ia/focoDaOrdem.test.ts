import { expect, test } from 'bun:test'
import { setaParaFocar } from './focoDaOrdem'

test('o foco fica na mesma seta quando ela continua ligada', () => {
  expect(setaParaFocar(1, 3, -1)).toBe(-1)
  expect(setaParaFocar(1, 3, 1)).toBe(1)
})

test('na ponta da lista, o foco vai para a outra seta', () => {
  expect(setaParaFocar(0, 2, -1)).toBe(1)
  expect(setaParaFocar(1, 2, 1)).toBe(-1)
})
