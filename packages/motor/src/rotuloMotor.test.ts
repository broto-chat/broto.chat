import { expect, test } from 'bun:test'
import { rotuloMotor } from './motor/comum'

test('the label carries the run id and the step', () => {
  expect(rotuloMotor('abc')).toBe('[motor exec=abc]')
  expect(rotuloMotor('abc', 'resumo')).toBe('[motor exec=abc] resumo')
})
