import { describe, expect, test } from 'bun:test'
import { ofPeriod } from './periodUsage'

describe('ofPeriod', () => {
  const loaded = { days: 7, rows: [1] }

  test('keeps the data of the chosen period', () => {
    expect(ofPeriod(loaded, 7)).toBe(loaded)
  })

  test('drops the data of another period, so the export never carries it under the new name', () => {
    expect(ofPeriod(loaded, 30)).toBeNull()
  })

  test('has nothing before the first answer', () => {
    expect(ofPeriod(null, 7)).toBeNull()
  })
})
