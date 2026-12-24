import { describe, expect, test } from 'bun:test'
import { en } from './en/core'
import { ptBR } from './pt-BR/core'

const marks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(',')

describe('engine core catalogs', () => {
  const keys = Object.keys(en) as (keyof typeof en)[]

  test('pt-BR has the same keys as English', () => {
    expect(Object.keys(ptBR).sort()).toEqual([...keys].sort())
  })

  test('no empty text and the same parameters in both languages', () => {
    for (const k of keys) {
      expect(en[k].trim()).not.toBe('')
      expect(ptBR[k].trim()).not.toBe('')
      expect(marks(ptBR[k])).toBe(marks(en[k]))
    }
  })

  test('English does not use an em dash', () => {
    for (const k of keys) expect(en[k]).not.toMatch(/[—–]/)
  })
})
