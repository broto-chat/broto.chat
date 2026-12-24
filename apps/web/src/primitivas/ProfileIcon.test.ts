import { expect, test } from 'bun:test'
import { DEFAULT_PROFILE, profileCode, readProfile } from './ProfileIcon'

test('the icon code round-trips', () => {
  expect(readProfile(profileCode({ forma: 'estrela', cor: 'bleu' }))).toEqual({
    forma: 'estrela',
    cor: 'bleu',
  })
  expect(readProfile(profileCode(DEFAULT_PROFILE))).toEqual(DEFAULT_PROFILE)
})

test('photo, empty or a shape that does not exist do not become an icon', () => {
  expect(readProfile('data:image/png;base64,abc')).toBeNull()
  expect(readProfile(null)).toBeNull()
  expect(readProfile('icone:dragao:bleu')).toBeNull()
  expect(readProfile('icone:estrela:creme')).toBeNull()
})
