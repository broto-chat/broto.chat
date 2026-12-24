import { expect, test } from 'bun:test'
import { wake } from './Broto'

test('wakes: only the 1st key wakes; the following ones keep the eyes open (#554)', () => {
  expect(wake('dorminhoco')).toBe(true)
  expect(wake('dorminhoco')).toBe(false)
  expect(wake('outro')).toBe(true)
})
