import { expect, test } from 'bun:test'
import {
  folderGroups,
  generateToolsExpectedIndex,
  generateToolsRecordedIndex,
  toolIndex,
} from './generate-tools'

test('the list of tool groups is up to date: run bun run ferramentas', () => {
  expect(generateToolsRecordedIndex()).toBe(generateToolsExpectedIndex())
})

test('the list takes only the groups, in the ORDEM of each file', () => {
  const files = [
    { nome: 'web.ts', conteudo: 'export const WEB_ORDER = 2\n' },
    { nome: 'files.ts', conteudo: 'export const FILES_ORDER = 1\n' },
    { nome: 'common.ts', conteudo: '' },
    { nome: 'commonManagement.ts', conteudo: '' },
    { nome: 'index.ts', conteudo: '' },
    { nome: 'web.test.ts', conteudo: '' },
  ]
  expect(folderGroups(files)).toEqual(['files', 'web'])
  expect(toolIndex(['files', 'web'])).toContain(
    'export const GROUPS: readonly (readonly Tool[])[] = [files, web]',
  )
})

test('a group without ORDEM does not slip in silently', () => {
  expect(() => folderGroups([{ nome: 'novo.ts', conteudo: 'export const newTools = []\n' }])).toThrow(
    'does not export an ORDER',
  )
})

test('a long list comes out one group per line, as the formatter leaves it', () => {
  const groups = Array.from({ length: 12 }, (_, i) => `grupoNumero${i}`)
  const index = toolIndex(groups)
  expect(index).toContain('  grupoNumero11,\n]\n')
  expect(index.split('\n').every((l) => l.length <= 110)).toBe(true)
})
