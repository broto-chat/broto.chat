import { expect, test } from 'bun:test'
import { aceita, LIBERADOS, licencaDe, recusados } from './licencas'

test('licença permissiva ou copyleft compatível com a AGPL passa, a fechada não', () => {
  expect(aceita('MIT')).toBe(true)
  expect(aceita('AGPL-3.0-only')).toBe(true)
  expect(aceita('LGPL-3.0+')).toBe(true)
  expect(aceita('GPL-2.0-only')).toBe(false)
  expect(aceita('SSPL-1.0')).toBe(false)
  expect(aceita('UNLICENSED')).toBe(false)
})

test('licença não declarada é recusada', () => {
  expect(aceita('')).toBe(false)
  expect(recusados([{ nome: 'sem', versao: '1.0.0', licenca: '' }])).toHaveLength(1)
})

test('expressão SPDX: OR passa se uma passa, AND só se todas passam', () => {
  expect(aceita('(MIT OR GPL-2.0-only)')).toBe(true)
  expect(aceita('MIT AND GPL-2.0-only')).toBe(false)
  expect(aceita('MIT AND Apache-2.0')).toBe(true)
  expect(aceita('Apache-2.0 WITH LLVM-exception')).toBe(true)
})

test('package.json antigo com { type } ou licenses: [{ type }]', () => {
  expect(licencaDe({ license: { type: 'MIT' } })).toBe('MIT')
  expect(licencaDe({ licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] })).toBe('MIT OR Apache-2.0')
  expect(licencaDe({})).toBe('')
})

test('nenhum pacote liberado à mão sem passar pela lista', () => {
  expect(LIBERADOS).toEqual({})
})
