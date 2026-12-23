import { expect, test } from 'bun:test'
import { codigoDoIcone, leIcone, simboloAleatorio, simboloDeWorkspaceValido, simboloDoId } from './icone'

test('the icon code round-trips', () => {
  expect(leIcone(codigoDoIcone({ forma: 'estrela', cor: 'bleu' }))).toEqual({ forma: 'estrela', cor: 'bleu' })
  expect(leIcone('data:image/png;base64,abc')).toBeNull()
  expect(leIcone('icone:dragao:bleu')).toBeNull()
  expect(leIcone('icone:estrela:creme')).toBeNull()
})

test('a workspace never ends up with Broto', () => {
  for (let i = 0; i < 200; i++) expect(simboloDeWorkspaceValido(simboloAleatorio())).toBe(true)
  for (let i = 0; i < 200; i++) expect(simboloDoId(`ws-${i}`).forma).not.toBe('mascote')
  expect(simboloDeWorkspaceValido('icone:mascote:ouro')).toBe(false)
})

test('the draw covers both ends of the list without leaving it', () => {
  expect(leIcone(simboloAleatorio(() => 0))).toEqual({ forma: 'folha', cor: 'vert' })
  expect(leIcone(simboloAleatorio(() => 0.9999))).toEqual({ forma: 'nuvem', cor: 'encre' })
})

test('the symbol taken from the id is always the same', () => {
  expect(simboloDoId('abc')).toEqual(simboloDoId('abc'))
})
