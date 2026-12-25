import { expect, test } from 'bun:test'
import { accept, licenseOf, RELEASED, rejected } from './licencas'

test('a permissive or AGPL-compatible copyleft license passes, a closed one does not', () => {
  expect(accept('MIT')).toBe(true)
  expect(accept('AGPL-3.0-only')).toBe(true)
  expect(accept('LGPL-3.0+')).toBe(true)
  expect(accept('GPL-2.0-only')).toBe(false)
  expect(accept('SSPL-1.0')).toBe(false)
  expect(accept('UNLICENSED')).toBe(false)
})

test('an undeclared license is refused', () => {
  expect(accept('')).toBe(false)
  expect(rejected([{ nome: 'sem', versao: '1.0.0', licenca: '' }])).toHaveLength(1)
})

test('SPDX expression: OR passes if one passes, AND only if all pass', () => {
  expect(accept('(MIT OR GPL-2.0-only)')).toBe(true)
  expect(accept('MIT AND GPL-2.0-only')).toBe(false)
  expect(accept('MIT AND Apache-2.0')).toBe(true)
  expect(accept('Apache-2.0 WITH LLVM-exception')).toBe(true)
})

test('old package.json with { type } or licenses: [{ type }]', () => {
  expect(licenseOf({ license: { type: 'MIT' } })).toBe('MIT')
  expect(licenseOf({ licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] })).toBe('MIT OR Apache-2.0')
  expect(licenseOf({})).toBe('')
})

test('no package released by hand without going through the list', () => {
  expect(RELEASED).toEqual({})
})
