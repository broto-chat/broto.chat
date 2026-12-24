import { describe, expect, test } from 'bun:test'
import { typeCatalogs } from '.'

const marks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(',')
const en = typeCatalogs.en as Record<string, string>
const ptBR = typeCatalogs['pt-BR'] as Record<string, string>

describe('types catalogs', () => {
  test('Portuguese has the same keys as English', () => {
    expect(Object.keys(ptBR).sort()).toEqual(Object.keys(en).sort())
  })

  test('no empty text and the same parameters in both languages', () => {
    for (const k of Object.keys(en)) {
      expect(en[k]?.trim()).not.toBe('')
      expect(ptBR[k]?.trim()).not.toBe('')
      expect(marks(ptBR[k] ?? '')).toBe(marks(en[k] ?? ''))
    }
  })

  test('English does not use a dash', () => {
    for (const k of Object.keys(en)) expect(en[k]).not.toMatch(/[—–]/)
  })
})
