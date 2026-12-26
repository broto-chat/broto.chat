import type { Agent } from './agent'
import type { Id } from './id'
import { withTexts } from './lazyTexts'
import type { Department, Permission } from './team'

export type Scope = 'tudo' | 'setores' | 'proprio'

export const SCOPES: { id: Scope; nome: string; descricao: string }[] = (
  ['tudo', 'setores', 'proprio'] as const
).map((id) => withTexts({ id }, { nome: `access.scope.${id}.name`, descricao: `access.scope.${id}.desc` }))

export interface WhoSees {
  pessoaId: Id
  escopo: Scope | null
  setores: Id[]
  permissoes: Set<Permission>
}

export function scopeOf(q: WhoSees, defaultValue: Scope): Scope {
  if (q.permissoes.has('equipe.ver_tudo')) return 'tudo'
  return q.escopo ?? defaultValue
}

export function visibleDepartments(q: WhoSees, defaultValue: Scope, departments: Department[]): Department[] {
  const e = scopeOf(q, defaultValue)
  if (e === 'tudo') return departments
  if (e === 'proprio') return []
  return departments.filter(
    (s) => q.setores.includes(s.id) || s.responsavelId === q.pessoaId || s.substitutoId === q.pessoaId,
  )
}

export function visibleAgents(
  q: WhoSees,
  defaultValue: Scope,
  agents: Agent[],
  departments: Department[],
  extra: { principalId: Id | null; nasConversas: Iterable<Id> },
): Agent[] {
  const e = scopeOf(q, defaultValue)
  if (e === 'tudo') return agents
  const always = new Set<Id>(extra.nasConversas)
  if (extra.principalId) always.add(extra.principalId)
  const myDepartments = new Set(visibleDepartments(q, defaultValue, departments).map((s) => s.id))
  return agents.filter(
    (a) =>
      always.has(a.id) ||
      a.responsavelId === q.pessoaId ||
      a.criadoPor === q.pessoaId ||
      (e === 'setores' && a.setorId !== null && myDepartments.has(a.setorId)),
  )
}
