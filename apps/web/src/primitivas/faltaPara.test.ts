import { expect, test } from 'bun:test'
import { faltaPara } from './faltaPara'

test('how much is left, in short words', () => {
  expect(faltaPara(40 * 60_000, 0)).toBe('40 min')
  expect(faltaPara(10_000, 0)).toBe('1 min')
  expect(faltaPara(23 * 3600_000, 0)).toBe('23 h')
  expect(faltaPara(5 * 24 * 3600_000, 0)).toBe('5 dias')
})
