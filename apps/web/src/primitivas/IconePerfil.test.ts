import { expect, test } from 'bun:test'
import { codigoDoPerfil, lePerfil, PERFIL_PADRAO } from './IconePerfil'

test('the icon code round-trips', () => {
  expect(lePerfil(codigoDoPerfil({ forma: 'estrela', cor: 'bleu' }))).toEqual({
    forma: 'estrela',
    cor: 'bleu',
  })
  expect(lePerfil(codigoDoPerfil(PERFIL_PADRAO))).toEqual(PERFIL_PADRAO)
})

test('photo, empty or a shape that does not exist do not become an icon', () => {
  expect(lePerfil('data:image/png;base64,abc')).toBeNull()
  expect(lePerfil(null)).toBeNull()
  expect(lePerfil('icone:dragao:bleu')).toBeNull()
  expect(lePerfil('icone:estrela:creme')).toBeNull()
})
