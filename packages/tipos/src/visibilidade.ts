import type { Agente } from './agente'
import type { Permissao, Setor } from './equipe'
import type { Id } from './id'
import { comTextos } from './textosLazy'

export type Escopo = 'tudo' | 'setores' | 'proprio'

export const ESCOPOS: { id: Escopo; nome: string; descricao: string }[] = (
  ['tudo', 'setores', 'proprio'] as const
).map((id) => comTextos({ id }, { nome: `access.scope.${id}.name`, descricao: `access.scope.${id}.desc` }))

export interface QuemVe {
  pessoaId: Id
  escopo: Escopo | null
  setores: Id[]
  permissoes: Set<Permissao>
}

export function escopoDe(q: QuemVe, padrao: Escopo): Escopo {
  if (q.permissoes.has('equipe.ver_tudo')) return 'tudo'
  return q.escopo ?? padrao
}

export function setoresVisiveis(q: QuemVe, padrao: Escopo, setores: Setor[]): Setor[] {
  const e = escopoDe(q, padrao)
  if (e === 'tudo') return setores
  if (e === 'proprio') return []
  return setores.filter(
    (s) => q.setores.includes(s.id) || s.responsavelId === q.pessoaId || s.substitutoId === q.pessoaId,
  )
}

export function agentesVisiveis(
  q: QuemVe,
  padrao: Escopo,
  agentes: Agente[],
  setores: Setor[],
  extras: { principalId: Id | null; nasConversas: Iterable<Id> },
): Agente[] {
  const e = escopoDe(q, padrao)
  if (e === 'tudo') return agentes
  const sempre = new Set<Id>(extras.nasConversas)
  if (extras.principalId) sempre.add(extras.principalId)
  const meusSetores = new Set(setoresVisiveis(q, padrao, setores).map((s) => s.id))
  return agentes.filter(
    (a) =>
      sempre.has(a.id) ||
      a.responsavelId === q.pessoaId ||
      a.criadoPor === q.pessoaId ||
      (e === 'setores' && a.setorId !== null && meusSetores.has(a.setorId)),
  )
}
