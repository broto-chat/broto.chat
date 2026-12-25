import { expect, test } from 'bun:test'
import type { Skill } from '@broto/types'
import { activeSkills } from './skillList'

const skill = (id: string, state: Skill['estado'] = 'active'): Skill => ({
  id,
  workspaceId: 'w',
  agenteId: null,
  nome: id,
  titulo: id,
  descricao: '',
  instrucao: 'x',
  estado: state,
  usos: 0,
  criadoEm: 1,
  atualizadoEm: 1,
})

test('a proposal never joins the skills in use', () => {
  expect(activeSkills([skill('a')], skill('b', 'proposed'))).toEqual([skill('a')])
})

test('a proposal that is turned on joins them, and changes replace the old version', () => {
  const list = activeSkills([skill('a')], skill('b'))
  expect(list.map((h) => h.id)).toEqual(['a', 'b'])
  expect(activeSkills(list, { ...skill('a'), titulo: 'new' }).map((h) => h.titulo)).toEqual(['new', 'b'])
})

test('a removed skill leaves', () => {
  expect(activeSkills([skill('a'), skill('b')], skill('a'), true)).toEqual([skill('b')])
})
