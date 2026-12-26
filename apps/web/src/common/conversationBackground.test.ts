import { expect, test } from 'bun:test'
import {
  backgroundOf,
  backgroundShown,
  changeBackground,
  hasOwn,
  readPreferences,
  WITHOUT_BACKGROUND,
} from './conversationBackground'

test('reads only known backgrounds', () => {
  expect(readPreferences(null)).toEqual(WITHOUT_BACKGROUND)
  expect(readPreferences('lixo')).toEqual(WITHOUT_BACKGROUND)
  expect(readPreferences('{"todas":"ceu","conversas":{"a":"pontos","b":"foto"}}')).toEqual({
    todas: 'ceu',
    conversas: { a: 'pontos' },
  })
  expect(readPreferences('{"todas":"xadrez"}').todas).toBe('nenhum')
})

test("the conversation background beats the all-conversations one; changing all clears this one's own", () => {
  let p = changeBackground(WITHOUT_BACKGROUND, 'todas', 'a', 'pontos')
  expect(backgroundOf(p, 'a')).toBe('pontos')
  p = changeBackground(p, 'esta', 'a', 'ceu')
  expect(backgroundOf(p, 'a')).toBe('ceu')
  expect(backgroundOf(p, 'b')).toBe('pontos')
  expect(hasOwn(p, 'a')).toBe(true)
  p = changeBackground(p, 'esta', 'a', 'nenhum')
  expect(backgroundOf(p, 'a')).toBe('nenhum')
  p = changeBackground(p, 'todas', 'a', 'brotos')
  expect(hasOwn(p, 'a')).toBe(false)
  expect(backgroundOf(p, 'a')).toBe('brotos')
})

test('a conversation with no messages shows the brotos until a background is chosen', () => {
  expect(backgroundShown(WITHOUT_BACKGROUND, 'a', true)).toBe('brotos')
  expect(backgroundShown(WITHOUT_BACKGROUND, 'a', false)).toBe('nenhum')
  const own = changeBackground(WITHOUT_BACKGROUND, 'esta', 'a', 'nenhum')
  expect(backgroundShown(own, 'a', true)).toBe('nenhum')
  expect(backgroundShown(changeBackground(own, 'todas', 'b', 'ceu'), 'b', true)).toBe('ceu')
})
