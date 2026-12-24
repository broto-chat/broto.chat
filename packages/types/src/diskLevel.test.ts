import { expect, test } from 'bun:test'
import { diskLevel } from './versions'

const GB = 1024 ** 3

test('a nearly full disk is low space in percent and in GB at the same time', () => {
  expect(diskLevel(4.9 * GB, 494 * GB)).toBe('quase')
  expect(diskLevel(150 * GB, 2000 * GB)).toBe('ok')
  expect(diskLevel(6 * GB, 50 * GB)).toBe('ok')
  expect(diskLevel(4 * GB, 50 * GB)).toBe('quase')
  expect(diskLevel(20 * GB, 494 * GB)).toBe('ok')
})
