import { expect, test } from 'bun:test'
import { t } from '../../common/i18n'
import { SETTINGS_INDEX, settingsSearch } from './settingsIndex'

const everything = () => true

const titles = (term: string, can = everything) => settingsSearch(term, can).map((a) => t(a.titulo))

test('finds by title or by other words, without accents and in any order', () => {
  expect(settingsSearch('timezone', everything).map((a) => a.caminho)).toEqual(['workspace'])
  expect(titles('2FA')).toEqual(['Two-step verification'])
  expect(titles('budget')).toEqual(['Monthly cap'])
  expect(titles('cap monthly')).toEqual(['Monthly cap'])
  expect(settingsSearch('   ', everything)).toEqual([])
})

test('title matches come before matches only in the other words', () => {
  const r = titles('backup')
  expect(r[0]).toBe('Download the backup')
  expect(r).toContain('Server backup')
})

test('only the sections the person can open', () => {
  expect(settingsSearch('auditoria', (s) => s !== 'auditoria')).toEqual([])
  expect(settingsSearch('cap', (s) => s !== 'ia/uso')).toEqual([])
})

test('every setting points to a section that exists', () => {
  const sections = new Set([
    'conta',
    'aparencia',
    'notificacoes',
    'inicio',
    'comportamento',
    'comportamento/autonomia',
    'ia',
    'ia/claude',
    'ia/voz',
    'ia/uso',
    'apps',
    'apps/loja',
    'apps/acesso',
    'apps/github',
    'maquinas',
    'cofre',
    'time',
    'pessoas',
    'cargos',
    'sso',
    'historico',
    'auditoria',
    'workspace',
    'servidor',
    'computador',
    'onde',
  ])
  for (const a of SETTINGS_INDEX) expect(sections.has(a.caminho)).toBe(true)
})
