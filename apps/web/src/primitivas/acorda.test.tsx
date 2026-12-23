import { expect, test } from 'bun:test'
import { acorda } from './Broto'

test('wakes: only the 1st key wakes; the following ones keep the eyes open (#554)', () => {
  expect(acorda('dorminhoco')).toBe(true)
  expect(acorda('dorminhoco')).toBe(false)
  expect(acorda('outro')).toBe(true)
})
