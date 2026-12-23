import { expect, test } from 'bun:test'
import { t } from '../../comum/i18n'
import { buscaAjustes, INDICE_DE_AJUSTES } from './indiceDeAjustes'

const tudo = () => true

const titulos = (termo: string, pode = tudo) => buscaAjustes(termo, pode).map((a) => t(a.titulo))

test('finds by title or by other words, without accents and in any order', () => {
  expect(buscaAjustes('timezone', tudo).map((a) => a.caminho)).toEqual(['workspace'])
  expect(titulos('2FA')).toEqual(['Two-step verification'])
  expect(titulos('budget')).toEqual(['Monthly cap'])
  expect(titulos('cap monthly')).toEqual(['Monthly cap'])
  expect(buscaAjustes('   ', tudo)).toEqual([])
})

test('title matches come before matches only in the other words', () => {
  const r = titulos('backup')
  expect(r[0]).toBe('Download the backup')
  expect(r).toContain('Server backup')
})

test('only the sections the person can open', () => {
  expect(buscaAjustes('auditoria', (s) => s !== 'auditoria')).toEqual([])
  expect(buscaAjustes('cap', (s) => s !== 'ia/uso')).toEqual([])
})

test('every setting points to a section that exists', () => {
  const secoes = new Set([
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
  for (const a of INDICE_DE_AJUSTES) expect(secoes.has(a.caminho)).toBe(true)
})
