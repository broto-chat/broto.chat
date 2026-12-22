import { expect, test } from 'bun:test'
import { gruposDaPasta, indiceDasFerramentas, indiceEsperado, indiceGravado } from './gera-ferramentas'

test('the list of tool groups is up to date: run bun run ferramentas', () => {
  expect(indiceGravado()).toBe(indiceEsperado())
})

test('the list takes only the groups, in the ORDEM of each file', () => {
  const arquivos = [
    { nome: 'web.ts', conteudo: 'export const ORDEM = 2\n' },
    { nome: 'arquivos.ts', conteudo: 'export const ORDEM = 1\n' },
    { nome: 'comum.ts', conteudo: '' },
    { nome: 'comumGestao.ts', conteudo: '' },
    { nome: 'indice.ts', conteudo: '' },
    { nome: 'web.test.ts', conteudo: '' },
  ]
  expect(gruposDaPasta(arquivos)).toEqual(['arquivos', 'web'])
  expect(indiceDasFerramentas(['arquivos', 'web'])).toContain(
    'export const GRUPOS: readonly (readonly Ferramenta[])[] = [arquivos, web]',
  )
})

test('a group without ORDEM does not slip in silently', () => {
  expect(() => gruposDaPasta([{ nome: 'novo.ts', conteudo: 'export const ferramentas = []\n' }])).toThrow(
    'does not export ORDEM',
  )
})

test('a long list comes out one group per line, as the formatter leaves it', () => {
  const grupos = Array.from({ length: 12 }, (_, i) => `grupoNumero${i}`)
  const indice = indiceDasFerramentas(grupos)
  expect(indice).toContain('  grupoNumero11,\n]\n')
  expect(indice.split('\n').every((l) => l.length <= 110)).toBe(true)
})
