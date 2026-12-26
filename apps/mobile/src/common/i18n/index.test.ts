import { afterEach, expect, test } from 'bun:test'
import type { Person } from '@broto/types'
import { change } from '@/client/state'
import { currentLanguage, t, tp } from './index'

const withLanguage = (language: Person['idioma']) =>
  change((e) => ({ ...e, pessoa: { id: 'p', nome: 'Ana', email: 'a@b.c', idioma: language } as Person }))

afterEach(() => change((e) => ({ ...e, pessoa: null })))

test('without a person it follows the device and falls back to English', () => {
  expect(currentLanguage()).toBe('en')
  expect(t('common.back')).toBe('Back')
})

test("uses the person's language", () => {
  withLanguage('pt-BR')
  expect(t('common.back')).toBe('Voltar')
  expect(tp('menu.working', 2)).toBe('2 agentes trabalhando')
})

test('chat steps plural follows the app language', () => {
  withLanguage('pt-BR')
  expect(tp('chat.steps', 1)).toBe('1 passo')
  expect(tp('chat.steps', 2)).toBe('2 passos')
  withLanguage('en')
  expect(tp('chat.steps', 1)).toBe('1 step')
  expect(tp('chat.steps', 2)).toBe('2 steps')
})

test('a language without a catalog falls back to English', () => {
  withLanguage('es')
  expect(t('common.back')).toBe('Back')
  expect(tp('menu.working', 1)).toBe('1 agent working')
})
