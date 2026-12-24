import { expect, test } from 'bun:test'
import type { Agent } from '@broto/types'
import { appRoutine, whoDoes } from './appRoutine'

test('apps with and without a routine', () => {
  expect(appRoutine('github')?.nome).toBe('PRs waiting for review')
  expect(appRoutine('stripe')?.instrucao('Stripe')).toContain('In Stripe')
  expect(appRoutine('notion')).toBeNull()
  expect(appRoutine('mcp')).toBeNull()
})

test('only agents with access to the app, the main one last', () => {
  const a = (id: string, access: string | null, archived = false) =>
    ({ id, arquivado: archived, acessos: access ? { 'app:c1': access } : {} }) as unknown as Agent
  const r = whoDoes(
    [a('seiva', 'ler'), a('rui', 'escrever'), a('ana', null), a('velho', 'ler', true)],
    { id: 'c1' },
    'seiva',
  )
  expect(r.map((x) => x.id)).toEqual(['rui', 'seiva'])
})
