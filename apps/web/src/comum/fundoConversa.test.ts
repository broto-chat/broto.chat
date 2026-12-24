import { expect, test } from 'bun:test'
import { fundoDe, lePrefs, mudaFundo, SEM_FUNDO, temProprio } from './fundoConversa'

test('reads only known backgrounds', () => {
  expect(lePrefs(null)).toEqual(SEM_FUNDO)
  expect(lePrefs('lixo')).toEqual(SEM_FUNDO)
  expect(lePrefs('{"todas":"ceu","conversas":{"a":"pontos","b":"foto"}}')).toEqual({
    todas: 'ceu',
    conversas: { a: 'pontos' },
  })
  expect(lePrefs('{"todas":"xadrez"}').todas).toBe('nenhum')
})

test("the conversation background beats the all-conversations one; changing all clears this one's own", () => {
  let p = mudaFundo(SEM_FUNDO, 'todas', 'a', 'pontos')
  expect(fundoDe(p, 'a')).toBe('pontos')
  p = mudaFundo(p, 'esta', 'a', 'ceu')
  expect(fundoDe(p, 'a')).toBe('ceu')
  expect(fundoDe(p, 'b')).toBe('pontos')
  expect(temProprio(p, 'a')).toBe(true)
  p = mudaFundo(p, 'esta', 'a', 'nenhum')
  expect(fundoDe(p, 'a')).toBe('nenhum')
  p = mudaFundo(p, 'todas', 'a', 'brotos')
  expect(temProprio(p, 'a')).toBe(false)
  expect(fundoDe(p, 'a')).toBe('brotos')
})
