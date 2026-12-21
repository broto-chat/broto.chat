import { describe, expect, test } from 'bun:test'
import { en } from './en/nucleo'
import { ptBR } from './pt-BR/nucleo'

const marcas = (texto: string) => (texto.match(/\{\w+\}/g) ?? []).sort().join(',')

describe('catálogos do núcleo do motor', () => {
  const chaves = Object.keys(en) as (keyof typeof en)[]

  test('o português tem as mesmas chaves do inglês', () => {
    expect(Object.keys(ptBR).sort()).toEqual([...chaves].sort())
  })

  test('nenhum texto vazio e os mesmos parâmetros nos dois idiomas', () => {
    for (const k of chaves) {
      expect(en[k].trim()).not.toBe('')
      expect(ptBR[k].trim()).not.toBe('')
      expect(marcas(ptBR[k])).toBe(marcas(en[k]))
    }
  })

  test('o inglês não usa travessão', () => {
    for (const k of chaves) expect(en[k]).not.toMatch(/[—–]/)
  })
})
