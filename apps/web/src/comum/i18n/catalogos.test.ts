import { describe, expect, test } from 'bun:test'
import { en } from './catalogos/en'
import { ptBR } from './catalogos/pt-BR'

const marcas = (texto: string) => (texto.match(/\{\w+\}/g) ?? []).sort().join(',')

describe('interface catalogs', () => {
  const chaves = Object.keys(en) as (keyof typeof en)[]

  test('Portuguese has the same keys as English', () => {
    expect(Object.keys(ptBR).sort()).toEqual([...chaves].sort())
  })

  test('no empty text and the same parameters in both languages', () => {
    for (const k of chaves) {
      expect(en[k].trim()).not.toBe('')
      expect(ptBR[k].trim()).not.toBe('')
      expect(marcas(ptBR[k])).toBe(marcas(en[k]))
    }
  })

  test('English does not use em dashes', () => {
    for (const k of chaves) expect(en[k]).not.toMatch(/[—–]/)
  })
})
