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
  expect(settingsSearch('auditoria', (s) => s !== 'audit')).toEqual([])
  expect(settingsSearch('cap', (s) => s !== 'ai/usage')).toEqual([])
})

test('every setting points to a section that exists', () => {
  const sections = new Set([
    'account',
    'appearance',
    'notifications',
    'overview',
    'behavior',
    'behavior/autonomy',
    'ai',
    'ai/claude',
    'ai/voice',
    'ai/usage',
    'apps',
    'apps/store',
    'apps/access',
    'apps/github',
    'machines',
    'vault',
    'team',
    'people',
    'roles',
    'sso',
    'history',
    'audit',
    'workspace',
    'server',
    'computer',
    'where',
  ])
  for (const a of SETTINGS_INDEX) expect(sections.has(a.caminho)).toBe(true)
})
