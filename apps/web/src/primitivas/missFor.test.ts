import { expect, test } from 'bun:test'
import { missFor } from './missFor'

test('how much is left, in short words', () => {
  expect(missFor(40 * 60_000, 0)).toBe('40 min')
  expect(missFor(10_000, 0)).toBe('1 min')
  expect(missFor(23 * 3600_000, 0)).toBe('23 h')
  expect(missFor(5 * 24 * 3600_000, 0)).toBe('5 dias')
})
