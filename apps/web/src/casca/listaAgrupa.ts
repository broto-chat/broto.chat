import type { Agent, Conversation, Department } from '@broto/tipos'
import { type Chave, t } from '../comum/i18n'

export type Agrupamento = 'setor' | 'tipo' | 'atividade'

export const AGRUPAMENTOS: readonly (readonly [Agrupamento, Chave])[] = [
  ['setor', 'shell.list.groupBy.sector'],
  ['tipo', 'shell.list.groupBy.kind'],
  ['atividade', 'shell.list.groupBy.activity'],
]

export interface ItemDaLista {
  chave: string
  agente?: Agent
  conversa?: Conversation
}

export interface Grupo<T> {
  chave: string
  nome: string
  cor: string | null
  itens: T[]
}

export function setorDoCanal(agentesDoCanal: readonly string[], agentes: readonly Agent[]): string | null {
  const setores = new Set(
    agentesDoCanal.flatMap((id) => {
      const a = agentes.find((x) => x.id === id)
      return a ? [a.setorId] : []
    }),
  )
  if (setores.size !== 1) return null
  return [...setores][0] ?? null
}

export function podeAgruparPorSetor(setores: readonly Department[], agentes: readonly Agent[]): boolean {
  const ids = new Set(setores.map((s) => s.id))
  return new Set(agentes.flatMap((a) => (a.setorId && ids.has(a.setorId) ? [a.setorId] : []))).size >= 2
}

export function agrupa<T extends ItemDaLista>(
  itens: readonly T[],
  modo: Agrupamento,
  { setores, canais }: { setores: readonly Department[]; canais: ReadonlyMap<string, string | null> },
): Grupo<T>[] {
  if (modo === 'atividade')
    return itens.length ? [{ chave: 'tudo', nome: '', cor: null, itens: [...itens] }] : []
  const grupos: Grupo<T>[] =
    modo === 'tipo'
      ? [
          { chave: 'agentes', nome: t('shell.list.agents'), cor: null, itens: itens.filter((i) => i.agente) },
          {
            chave: 'canais',
            nome: t('shell.list.channels'),
            cor: null,
            itens: itens.filter((i) => !i.agente),
          },
        ]
      : [
          ...[...setores]
            .sort((x, y) => x.ordem - y.ordem)
            .map((s) => ({
              chave: s.id,
              nome: s.nome,
              cor: s.cor,
              itens: itens.filter((i) => setorDoItem(i, canais) === s.id),
            })),
          {
            chave: 'time',
            nome: t('shell.list.wholeTeam'),
            cor: null,
            itens: itens.filter((i) => {
              const s = setorDoItem(i, canais)
              return !s || !setores.some((x) => x.id === s)
            }),
          },
        ]
  return grupos.filter((g) => g.itens.length > 0)
}

function setorDoItem(i: ItemDaLista, canais: ReadonlyMap<string, string | null>) {
  if (i.agente) return i.agente.setorId
  return i.conversa ? (canais.get(i.conversa.id) ?? null) : null
}
