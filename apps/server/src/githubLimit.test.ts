import { expect, test } from 'bun:test'
import { HourLimit } from './githubLimit'

test('past the cap at that hour, the trigger is refused; the next hour frees it', () => {
  const l = new HourLimit(2)
  expect(l.attempt('r1', 0)).toBe(true)
  expect(l.attempt('r1', 1000)).toBe(true)
  expect(l.cut('r1', 2000)).toBe(false)
  expect(l.attempt('r1', 2000)).toBe(false)
  expect(l.cut('r1', 3000)).toBe(true)
  expect(l.attempt('r2', 3000)).toBe(true)
  expect(l.attempt('r1', 3_700_000)).toBe(true)
  expect(l.cut('r1', 3_700_000)).toBe(false)
})
