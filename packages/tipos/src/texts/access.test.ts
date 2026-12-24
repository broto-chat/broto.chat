import { afterEach, beforeEach, expect, test } from 'bun:test'
import { decide, MODES, modeName, policySummary } from '../autonomy'
import { createTranslator, registerTranslator } from '../i18n'
import { CHANNEL_ACTIONS, PERMISSION_GROUPS } from '../team'
import { versionNotice } from '../versions'
import { SCOPES } from '../visibilidade'
import { typeCatalogs } from '.'

const use = (language: 'en' | 'pt-BR') => {
  const t = createTranslator<string>(typeCatalogs, language)
  registerTranslator({ t: t.t, plural: t.plural, idioma: () => language })
}

beforeEach(() => use('pt-BR'))
afterEach(() => use('en'))

test('lazy labels follow the screen language', () => {
  expect(modeName('tudo')).toBe('Supervisionado')
  expect(MODES[0]?.descricao).toContain('Pede o ok')
  expect(SCOPES[0]?.nome).toBe('Todo o time')
  expect(CHANNEL_ACTIONS[0]?.titulo).toBe('Mandar mensagens')
  expect(PERMISSION_GROUPS[0]?.titulo).toBe('Conversas')
  use('en')
  expect(modeName('tudo')).toBe('Supervised')
  expect(SCOPES[0]?.nome).toBe('Whole team')
})

test('texts with parameters and plural in Portuguese', () => {
  expect(
    policySummary({
      modo: 'escrita',
      regras: [{ alvo: 'cat:dinheiro', decisao: 'negar' }],
      temporario: null,
    }),
  ).toBe('Cuidadoso · 1 regra')
  expect(versionNotice('1.0.0', { versaoMinimaApp: '2.0.0' })?.texto).toContain('é antigo para este servidor')
})
