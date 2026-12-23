import { expect, test } from 'bun:test'
import { t } from '../../comum/i18n'
import { buscaAjustes, INDICE_DE_AJUSTES } from './indiceDeAjustes'

const tudo = () => true

const titulos = (termo: string, pode = tudo) => buscaAjustes(termo, pode).map((a) => t(a.titulo))

test('acha pelo título ou por outras palavras, sem acento e em qualquer ordem', () => {
  expect(buscaAjustes('timezone', tudo).map((a) => a.caminho)).toEqual(['workspace'])
  expect(titulos('2FA')).toEqual(['Two-step verification'])
  expect(titulos('budget')).toEqual(['Monthly cap'])
  expect(titulos('cap monthly')).toEqual(['Monthly cap'])
  expect(buscaAjustes('   ', tudo)).toEqual([])
})

test('o que bate no título vem antes do que bate só nas outras palavras', () => {
  const r = titulos('backup')
  expect(r[0]).toBe('Download the backup')
  expect(r).toContain('Server backup')
})

test('só as seções que a pessoa pode abrir', () => {
  expect(buscaAjustes('auditoria', (s) => s !== 'auditoria')).toEqual([])
  expect(buscaAjustes('cap', (s) => s !== 'ia/uso')).toEqual([])
})

test('todo ajuste aponta para uma seção que existe', () => {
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
