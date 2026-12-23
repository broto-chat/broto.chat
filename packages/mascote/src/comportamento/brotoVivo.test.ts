import { expect, test } from 'bun:test'
import { EXPRESSOES_BROTO, GESTOS_VIVO, gestosDoMapa } from '@broto/tipos'
import { REACAO_BY_ID } from '../motor/reacoes'

test('every gesture of the living Broto map exists in the mascot catalog', () => {
  const fora = gestosDoMapa().filter((id) => !REACAO_BY_ID.has(id))
  expect(fora).toEqual([])
})

test('every expression of the living Broto map belongs to the mascot', () => {
  for (const g of Object.values(GESTOS_VIVO)) {
    expect((EXPRESSOES_BROTO as readonly string[]).includes(g.expressao)).toBe(true)
    if (g.expressaoPequena)
      expect((EXPRESSOES_BROTO as readonly string[]).includes(g.expressaoPequena)).toBe(true)
  }
})
