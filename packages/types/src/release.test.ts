import { describe, expect, test } from 'bun:test'
import { drawNumber, releasedFor, releasedPercent, validNumber } from './release'

describe('percentage released in the release', () => {
  test('reads the percentage from the file', () => {
    expect(releasedPercent('{"percentual": 25}')).toBe(25)
    expect(releasedPercent('{"percentual": 0}')).toBe(0)
    expect(releasedPercent('{"percentual": 100}')).toBe(100)
  })

  test('a release without the file (the old ones) applies to everyone', () => {
    expect(releasedPercent(null)).toBe(100)
  })

  test('a malformed file releases to everyone', () => {
    for (const t of [
      '',
      'abc',
      '{"percentual": "50"}',
      '{"percentual": 50.5}',
      '{"percentual": -1}',
      '{"percentual": 101}',
      '{}',
      '[]',
      'null',
      '25',
    ])
      expect(releasedPercent(t)).toBe(100)
  })
})

describe('installation number', () => {
  test('the draw stays between 0 and 99', () => {
    expect(drawNumber(() => 0)).toBe(0)
    expect(drawNumber(() => 0.999999)).toBe(99)
    expect(drawNumber(() => 0.42)).toBe(42)
    expect(drawNumber(() => 1)).toBe(99)
    for (let i = 0; i < 200; i++) expect(validNumber(drawNumber())).toBe(true)
  })

  test('only an integer from 0 to 99 counts', () => {
    expect(validNumber(0)).toBe(true)
    expect(validNumber(99)).toBe(true)
    for (const n of [-1, 100, 1.5, '7', null, undefined, Number.NaN]) expect(validNumber(n)).toBe(false)
  })
})

describe('the version only arrives if the number is below the percentage', () => {
  test('percentage edge', () => {
    expect(releasedFor(9, 10)).toBe(true)
    expect(releasedFor(10, 10)).toBe(false)
    expect(releasedFor(99, 100)).toBe(true)
    expect(releasedFor(0, 0)).toBe(false)
  })

  test('holding the version (0) reaches nobody; 100 reaches everyone', () => {
    for (let n = 0; n < 100; n++) {
      expect(releasedFor(n, 0)).toBe(false)
      expect(releasedFor(n, 100)).toBe(true)
    }
  })

  test('an invalid number does not receive', () => {
    expect(releasedFor(-1, 100)).toBe(false)
    expect(releasedFor(100, 100)).toBe(false)
  })
})
