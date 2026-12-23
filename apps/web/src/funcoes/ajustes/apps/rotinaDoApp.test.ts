import { expect, test } from 'bun:test'
import type { Agente } from '@broto/tipos'
import { quemFaz, rotinaDoApp } from './rotinaDoApp'

test('apps with and without a routine', () => {
  expect(rotinaDoApp('github')?.nome).toBe('PRs waiting for review')
  expect(rotinaDoApp('stripe')?.instrucao('Stripe')).toContain('In Stripe')
  expect(rotinaDoApp('notion')).toBeNull()
  expect(rotinaDoApp('mcp')).toBeNull()
})

test('only agents with access to the app, the main one last', () => {
  const a = (id: string, acesso: string | null, arquivado = false) =>
    ({ id, arquivado, acessos: acesso ? { 'app:c1': acesso } : {} }) as unknown as Agente
  const r = quemFaz(
    [a('seiva', 'ler'), a('rui', 'escrever'), a('ana', null), a('velho', 'ler', true)],
    { id: 'c1' },
    'seiva',
  )
  expect(r.map((x) => x.id)).toEqual(['rui', 'seiva'])
})
