import { expect, test } from 'bun:test'
import { byName, searchFilters, snippetPieces } from './filterSearch'

test('splits de: and em: from the text', () => {
  expect(searchFilters('migração de:Seiva em:#geral fatura')).toEqual({
    texto: 'migração fatura',
    de: 'seiva',
    em: 'geral',
  })
  expect(searchFilters('de:rui')).toEqual({ texto: '', de: 'rui' })
  expect(searchFilters('ideia de negócio')).toEqual({ texto: 'ideia de negócio' })
})

test('matches by the start of the name, accent-insensitive, and the exact one wins', () => {
  const l = [{ nome: 'Joãozinho' }, { nome: 'João' }]
  expect(byName(l, 'joao')?.nome).toBe('João')
  expect(byName(l, 'joaoz')?.nome).toBe('Joãozinho')
  expect(byName(l, 'x')).toBeUndefined()
})

test('the snippet becomes pieces with the matches marked', () => {
  expect(snippetPieces('a \u0002migracao\u0003 do \u0002fatur\u0003amento')).toEqual([
    { texto: 'a ', achado: false },
    { texto: 'migracao', achado: true },
    { texto: ' do ', achado: false },
    { texto: 'fatur', achado: true },
    { texto: 'amento', achado: false },
  ])
})
