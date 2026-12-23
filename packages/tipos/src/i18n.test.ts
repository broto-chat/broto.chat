import { describe, expect, test } from 'bun:test'
import { criaTradutor, idiomaDaTela, preenche, primeiroIdiomaDaTela } from './i18n'

const en = {
  'a.oi': 'Hello, {nome}',
  'a.so_en': 'Only English',
  'a.itens.one': '{n} item',
  'a.itens.other': '{n} items',
}
const ptBR = {
  'a.oi': 'Oi, {nome}',
  'a.so_en': undefined as unknown as string,
  'a.itens.one': '{n} item',
  'a.itens.other': '{n} itens',
}

describe('i18n', () => {
  test('screen language falls back to English when there is no translation', () => {
    expect(idiomaDaTela('pt-PT')).toBe('pt-BR')
    expect(idiomaDaTela('pt')).toBe('pt-BR')
    expect(idiomaDaTela('en-GB')).toBe('en')
    expect(idiomaDaTela('es')).toBe('en')
    expect(idiomaDaTela(undefined)).toBe('en')
  })

  test('picks the first language the screen understands', () => {
    expect(primeiroIdiomaDaTela(['fr-FR', 'pt-BR', 'en'])).toBe('pt-BR')
    expect(primeiroIdiomaDaTela(['fr'])).toBe('en')
  })

  test('fills parameters and leaves what is missing', () => {
    expect(preenche('Hi {a} {b}', { a: 'x' })).toBe('Hi x {b}')
  })

  test('translates, falls back to English and inflects the plural', () => {
    const pt = criaTradutor({ en, 'pt-BR': ptBR }, 'pt-BR')
    expect(pt.t('a.oi', { nome: 'Rita' })).toBe('Oi, Rita')
    expect(pt.t('a.so_en')).toBe('Only English')
    expect(pt.plural('a.itens', 1)).toBe('1 item')
    expect(pt.plural('a.itens', 3)).toBe('3 itens')
    const ing = criaTradutor({ en, 'pt-BR': ptBR }, 'en')
    expect(ing.plural('a.itens', 3)).toBe('3 items')
  })
})
