import { expect, test } from 'bun:test'
import { nivelDoDisco } from './versoes'

const GB = 1024 ** 3

test('a nearly full disk is low space in percent and in GB at the same time', () => {
  expect(nivelDoDisco(4.9 * GB, 494 * GB)).toBe('quase')
  expect(nivelDoDisco(150 * GB, 2000 * GB)).toBe('ok')
  expect(nivelDoDisco(6 * GB, 50 * GB)).toBe('ok')
  expect(nivelDoDisco(4 * GB, 50 * GB)).toBe('quase')
  expect(nivelDoDisco(20 * GB, 494 * GB)).toBe('ok')
})
