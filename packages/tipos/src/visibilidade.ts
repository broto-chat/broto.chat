import type { Agente } from './agente'
import type { Permissao, Setor } from './equipe'
import type { Id } from './id'

export type Escopo = 'tudo' | 'setores' | 'proprio'

export const ESCOPOS: { id: Escopo; nome: string; descricao: string }[] = [
  { id: 'tudo', nome: 'Todo o time', descricao: 'Vê todos os setores e agentes' },
  { id: 'setores', nome: 'Os seus setores', descricao: 'Vê os setores de que faz parte ou que lidera' },
  { id: 'proprio', nome: 'Só os seus agentes', descricao: 'Vê os agentes de que cuida ou que criou' },
]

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
