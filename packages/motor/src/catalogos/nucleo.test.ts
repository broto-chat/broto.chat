import { describe, expect, test } from 'bun:test'
import { en } from './en/nucleo'
import { ptBR } from './pt-BR/nucleo'

const marcas = (texto: string) => (texto.match(/\{\w+\}/g) ?? []).sort().join(',')

describe('engine core catalogs', () => {
  const chaves = Object.keys(en) as (keyof typeof en)[]

  test('pt-BR has the same keys as English', () => {
    expect(Object.keys(ptBR).sort()).toEqual([...chaves].sort())
  })

  test('no empty text and the same parameters in both languages', () => {
    for (const k of chaves) {
      expect(en[k].trim()).not.toBe('')
      expect(ptBR[k].trim()).not.toBe('')
      expect(marcas(ptBR[k])).toBe(marcas(en[k]))
    }
  })

  test('English does not use an em dash', () => {
    for (const k of chaves) expect(en[k]).not.toMatch(/[—–]/)
  })
})
