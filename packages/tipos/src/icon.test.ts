import { expect, test } from 'bun:test'
import { iconCode, randomSymbol, readIcon, symbolOfId, validWorkspaceSymbol } from './icon'

test('the icon code round-trips', () => {
  expect(readIcon(iconCode({ forma: 'estrela', cor: 'bleu' }))).toEqual({ forma: 'estrela', cor: 'bleu' })
  expect(readIcon('data:image/png;base64,abc')).toBeNull()
  expect(readIcon('icone:dragao:bleu')).toBeNull()
  expect(readIcon('icone:estrela:creme')).toBeNull()
})

test('a workspace never ends up with Broto', () => {
  for (let i = 0; i < 200; i++) expect(validWorkspaceSymbol(randomSymbol())).toBe(true)
  for (let i = 0; i < 200; i++) expect(symbolOfId(`ws-${i}`).forma).not.toBe('mascote')
  expect(validWorkspaceSymbol('icone:mascote:ouro')).toBe(false)
})

test('the draw covers both ends of the list without leaving it', () => {
  expect(readIcon(randomSymbol(() => 0))).toEqual({ forma: 'folha', cor: 'vert' })
  expect(readIcon(randomSymbol(() => 0.9999))).toEqual({ forma: 'nuvem', cor: 'encre' })
})

test('the symbol taken from the id is always the same', () => {
  expect(symbolOfId('abc')).toEqual(symbolOfId('abc'))
})
