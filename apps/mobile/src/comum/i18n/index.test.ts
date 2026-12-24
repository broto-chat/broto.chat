import { afterEach, expect, test } from 'bun:test'
import type { Person } from '@broto/types'
import { muda } from '@/cliente/estado'
import { idiomaAtual, t, tp } from './index'

const comIdioma = (idioma: Person['idioma']) =>
  muda((e) => ({ ...e, pessoa: { id: 'p', nome: 'Ana', email: 'a@b.c', idioma } as Person }))

afterEach(() => muda((e) => ({ ...e, pessoa: null })))

test('without a person it follows the device and falls back to English', () => {
  expect(idiomaAtual()).toBe('en')
  expect(t('common.back')).toBe('Back')
})

test("uses the person's language", () => {
  comIdioma('pt-BR')
  expect(t('common.back')).toBe('Voltar')
  expect(tp('menu.working', 2)).toBe('2 agentes trabalhando')
})

test('a language without a catalog falls back to English', () => {
  comIdioma('es')
  expect(t('common.back')).toBe('Back')
  expect(tp('menu.working', 1)).toBe('1 agent working')
})
