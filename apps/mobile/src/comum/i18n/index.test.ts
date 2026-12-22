import { afterEach, expect, test } from 'bun:test'
import type { Pessoa } from '@broto/tipos'
import { muda } from '@/cliente/estado'
import { idiomaAtual, t, tp } from './index'

const comIdioma = (idioma: Pessoa['idioma']) =>
  muda((e) => ({ ...e, pessoa: { id: 'p', nome: 'Ana', email: 'a@b.c', idioma } as Pessoa }))

afterEach(() => muda((e) => ({ ...e, pessoa: null })))

test('sem pessoa segue o aparelho e cai em inglês', () => {
  expect(idiomaAtual()).toBe('en')
  expect(t('common.back')).toBe('Back')
})

test('usa o idioma da pessoa', () => {
  comIdioma('pt-BR')
  expect(t('common.back')).toBe('Voltar')
  expect(tp('menu.working', 2)).toBe('2 agentes trabalhando')
})

test('idioma sem catálogo cai em inglês', () => {
  comIdioma('es')
  expect(t('common.back')).toBe('Back')
  expect(tp('menu.working', 1)).toBe('1 agent working')
})
