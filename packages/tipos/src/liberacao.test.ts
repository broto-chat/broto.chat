import { describe, expect, test } from 'bun:test'
import { liberadaPara, numeroValido, percentualLiberado, sorteiaNumero } from './liberacao'

describe('percentual liberado na release', () => {
  test('lê o percentual do arquivo', () => {
    expect(percentualLiberado('{"percentual": 25}')).toBe(25)
    expect(percentualLiberado('{"percentual": 0}')).toBe(0)
    expect(percentualLiberado('{"percentual": 100}')).toBe(100)
  })

  test('release sem o arquivo (as antigas) vale para todos', () => {
    expect(percentualLiberado(null)).toBe(100)
  })

  test('arquivo malformado libera para todos', () => {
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

describe('número da instalação', () => {
  test('o sorteio fica entre 0 e 99', () => {
    expect(sorteiaNumero(() => 0)).toBe(0)
    expect(sorteiaNumero(() => 0.999999)).toBe(99)
    expect(sorteiaNumero(() => 0.42)).toBe(42)
    expect(sorteiaNumero(() => 1)).toBe(99)
    for (let i = 0; i < 200; i++) expect(numeroValido(sorteiaNumero())).toBe(true)
  })

  test('só inteiro de 0 a 99 vale', () => {
    expect(numeroValido(0)).toBe(true)
    expect(numeroValido(99)).toBe(true)
    for (const n of [-1, 100, 1.5, '7', null, undefined, Number.NaN]) expect(numeroValido(n)).toBe(false)
  })
})

describe('a versão chega só se o número for menor que o percentual', () => {
  test('borda do percentual', () => {
    expect(liberadaPara(9, 10)).toBe(true)
    expect(liberadaPara(10, 10)).toBe(false)
    expect(liberadaPara(99, 100)).toBe(true)
    expect(liberadaPara(0, 0)).toBe(false)
  })

  test('segurar a versão (0) não chega a ninguém; 100 chega a todos', () => {
    for (let n = 0; n < 100; n++) {
      expect(liberadaPara(n, 0)).toBe(false)
      expect(liberadaPara(n, 100)).toBe(true)
    }
  })

  test('número inválido não recebe', () => {
    expect(liberadaPara(-1, 100)).toBe(false)
    expect(liberadaPara(100, 100)).toBe(false)
  })
})
