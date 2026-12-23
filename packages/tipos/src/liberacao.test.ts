import { describe, expect, test } from 'bun:test'
import { liberadaPara, numeroValido, percentualLiberado, sorteiaNumero } from './liberacao'

describe('percentage released in the release', () => {
  test('reads the percentage from the file', () => {
    expect(percentualLiberado('{"percentual": 25}')).toBe(25)
    expect(percentualLiberado('{"percentual": 0}')).toBe(0)
    expect(percentualLiberado('{"percentual": 100}')).toBe(100)
  })

  test('a release without the file (the old ones) applies to everyone', () => {
    expect(percentualLiberado(null)).toBe(100)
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
      expect(percentualLiberado(t)).toBe(100)
  })
})

describe('installation number', () => {
  test('the draw stays between 0 and 99', () => {
    expect(sorteiaNumero(() => 0)).toBe(0)
    expect(sorteiaNumero(() => 0.999999)).toBe(99)
    expect(sorteiaNumero(() => 0.42)).toBe(42)
    expect(sorteiaNumero(() => 1)).toBe(99)
    for (let i = 0; i < 200; i++) expect(numeroValido(sorteiaNumero())).toBe(true)
  })

  test('only an integer from 0 to 99 counts', () => {
    expect(numeroValido(0)).toBe(true)
    expect(numeroValido(99)).toBe(true)
    for (const n of [-1, 100, 1.5, '7', null, undefined, Number.NaN]) expect(numeroValido(n)).toBe(false)
  })
})

describe('the version only arrives if the number is below the percentage', () => {
  test('percentage edge', () => {
    expect(liberadaPara(9, 10)).toBe(true)
    expect(liberadaPara(10, 10)).toBe(false)
    expect(liberadaPara(99, 100)).toBe(true)
    expect(liberadaPara(0, 0)).toBe(false)
  })

  test('holding the version (0) reaches nobody; 100 reaches everyone', () => {
    for (let n = 0; n < 100; n++) {
      expect(liberadaPara(n, 0)).toBe(false)
      expect(liberadaPara(n, 100)).toBe(true)
    }
  })

  test('an invalid number does not receive', () => {
    expect(liberadaPara(-1, 100)).toBe(false)
    expect(liberadaPara(100, 100)).toBe(false)
  })
})
