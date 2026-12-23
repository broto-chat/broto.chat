import { expect, test } from 'bun:test'
import { aceita, LIBERADOS, licencaDe, recusados } from './licencas'

test('a permissive or AGPL-compatible copyleft license passes, a closed one does not', () => {
  expect(aceita('MIT')).toBe(true)
  expect(aceita('AGPL-3.0-only')).toBe(true)
  expect(aceita('LGPL-3.0+')).toBe(true)
  expect(aceita('GPL-2.0-only')).toBe(false)
  expect(aceita('SSPL-1.0')).toBe(false)
  expect(aceita('UNLICENSED')).toBe(false)
})

test('an undeclared license is refused', () => {
  expect(aceita('')).toBe(false)
  expect(recusados([{ nome: 'sem', versao: '1.0.0', licenca: '' }])).toHaveLength(1)
})

test('SPDX expression: OR passes if one passes, AND only if all pass', () => {
  expect(aceita('(MIT OR GPL-2.0-only)')).toBe(true)
  expect(aceita('MIT AND GPL-2.0-only')).toBe(false)
  expect(aceita('MIT AND Apache-2.0')).toBe(true)
  expect(aceita('Apache-2.0 WITH LLVM-exception')).toBe(true)
})

test('old package.json with { type } or licenses: [{ type }]', () => {
  expect(licencaDe({ license: { type: 'MIT' } })).toBe('MIT')
  expect(licencaDe({ licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] })).toBe('MIT OR Apache-2.0')
  expect(licencaDe({})).toBe('')
})

test('no package released by hand without going through the list', () => {
  expect(LIBERADOS).toEqual({})
})
