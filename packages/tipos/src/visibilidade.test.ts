import { expect, test } from 'bun:test'
import type { Agent } from './agent'
import type { Department, Permission } from './team'
import { scopeOf, visibleAgents, visibleDepartments } from './visibilidade'

const department = (id: string, responsibleId: string | null = null) =>
  ({ id, responsavelId: responsibleId, substitutoId: null }) as Department
const agentEntry = (id: string, d: Partial<Agent> = {}) =>
  ({ id, setorId: null, responsavelId: null, criadoPor: null, ...d }) as Agent
const departments = [department('vendas', 'marina'), department('produto'), department('fin')]
const agents = [
  agentEntry('max', { setorId: 'vendas' }),
  agentEntry('teo', { setorId: 'produto' }),
  agentEntry('rui', { setorId: 'fin' }),
  agentEntry('bia', { responsavelId: 'caio' }),
  agentEntry('seiva'),
]
const who = (
  personId: string,
  d: { escopo?: 'tudo' | 'setores' | 'proprio' | null; setores?: string[]; p?: Permission[] } = {},
) => ({
  pessoaId: personId,
  escopo: d.escopo ?? null,
  setores: d.setores ?? [],
  permissoes: new Set<Permission>(d.p ?? []),
})
const extra = { principalId: 'seiva', nasConversas: [] as string[] }
const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort()

test('seeing the whole team beats the scope', () => {
  expect(scopeOf(who('a', { escopo: 'proprio', p: ['equipe.ver_tudo'] }), 'setores')).toBe('tudo')
  expect(scopeOf(who('a'), 'setores')).toBe('setores')
  expect(scopeOf(who('a', { escopo: 'proprio' }), 'tudo')).toBe('proprio')
})

test('departments: the ones it joins or leads, plus its own and the main one', () => {
  const caio = who('caio', { setores: ['produto'] })
  expect(ids(visibleDepartments(caio, 'setores', departments))).toEqual(['produto'])
  expect(ids(visibleAgents(caio, 'setores', agents, departments, extra))).toEqual(['bia', 'seiva', 'teo'])
  const marina = who('marina')
  expect(ids(visibleAgents(marina, 'setores', agents, departments, extra))).toEqual(['max', 'seiva'])
})

test('own: only theirs, the main one and whoever is in their conversations', () => {
  const caio = who('caio', { escopo: 'proprio', setores: ['produto'] })
  expect(visibleDepartments(caio, 'tudo', departments)).toEqual([])
  expect(
    ids(visibleAgents(caio, 'tudo', agents, departments, { principalId: 'seiva', nasConversas: ['rui'] })),
  ).toEqual(['bia', 'rui', 'seiva'])
})
