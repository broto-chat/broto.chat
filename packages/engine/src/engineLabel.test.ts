import { expect, test } from 'bun:test'
import { engineLabel } from './engine/common'

test('the label carries the run id and the step', () => {
  expect(engineLabel('abc')).toBe('[motor exec=abc]')
  expect(engineLabel('abc', 'resumo')).toBe('[motor exec=abc] resumo')
})
