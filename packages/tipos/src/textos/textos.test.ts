import { describe, expect, test } from 'bun:test'
import { catalogosDoTipos } from '.'

const marcas = (texto: string) => (texto.match(/\{\w+\}/g) ?? []).sort().join(',')
const en = catalogosDoTipos.en as Record<string, string>
const ptBR = catalogosDoTipos['pt-BR'] as Record<string, string>

describe('catálogos do tipos', () => {
  test('o português tem as mesmas chaves do inglês', () => {
    expect(Object.keys(ptBR).sort()).toEqual(Object.keys(en).sort())
  })

  test('nenhum texto vazio e os mesmos parâmetros nos dois idiomas', () => {
    for (const k of Object.keys(en)) {
      expect(en[k]?.trim()).not.toBe('')
      expect(ptBR[k]?.trim()).not.toBe('')
      expect(marcas(ptBR[k] ?? '')).toBe(marcas(en[k] ?? ''))
    }
  })

  test('o inglês não usa travessão', () => {
    for (const k of Object.keys(en)) expect(en[k]).not.toMatch(/[—–]/)
  })
})
