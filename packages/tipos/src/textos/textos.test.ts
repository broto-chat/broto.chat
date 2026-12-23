import { describe, expect, test } from 'bun:test'
import { catalogosDoTipos } from '.'

const marcas = (texto: string) => (texto.match(/\{\w+\}/g) ?? []).sort().join(',')
const en = catalogosDoTipos.en as Record<string, string>
const ptBR = catalogosDoTipos['pt-BR'] as Record<string, string>

describe('types catalogs', () => {
  test('Portuguese has the same keys as English', () => {
    expect(Object.keys(ptBR).sort()).toEqual(Object.keys(en).sort())
  })

  test('no empty text and the same parameters in both languages', () => {
    for (const k of Object.keys(en)) {
      expect(en[k]?.trim()).not.toBe('')
      expect(ptBR[k]?.trim()).not.toBe('')
      expect(marcas(ptBR[k] ?? '')).toBe(marcas(en[k] ?? ''))
    }
  })

  test('English does not use a dash', () => {
    for (const k of Object.keys(en)) expect(en[k]).not.toMatch(/[—–]/)
  })
})
