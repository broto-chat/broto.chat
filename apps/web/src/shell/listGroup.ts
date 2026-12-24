import type { Agent, Conversation, Department } from '@broto/types'
import { t } from '../common/i18n'

export { type RequestsRequestRecord as Pedido, requestsByAgent as pedidosPorAgente } from '../common/requests'

export interface ListItem {
  chave: string
  agente?: Agent
  conversa?: Conversation
}

export interface Group<T> {
  chave: string
  nome: string
  marca: 'precisa' | 'trabalhando' | null
  recolhe: boolean
  itens: T[]
}

export function groupLateral<T extends ListItem>(
  items: readonly T[],
  {
    setores,
    pedidos,
    ocupados,
    fixadas,
  }: {
    setores: readonly Department[]
    pedidos: ReadonlyMap<string, unknown>
    ocupados: ReadonlySet<string>
    fixadas: readonly string[]
  },
): Group<T>[] {
  const agents = items.filter((i) => i.agente && !fixadas.includes(i.chave))
  const need = agents.filter((i) => pedidos.has(i.chave))
  const working = agents.filter((i) => !pedidos.has(i.chave) && ocupados.has(i.chave))
  const rest = agents.filter((i) => !pedidos.has(i.chave) && !ocupados.has(i.chave))
  const byDepartment = [...setores]
    .sort((x, y) => x.ordem - y.ordem)
    .map((s) => ({
      chave: s.id,
      nome: s.nome,
      marca: null,
      recolhe: true,
      itens: rest.filter((i) => i.agente?.setorId === s.id),
    }))
  const withoutDepartment = rest.filter((i) => !setores.some((s) => s.id === i.agente?.setorId))
  const groups: Group<T>[] = [
    {
      chave: 'fixadas',
      nome: t('shell.list.pinned'),
      marca: null,
      recolhe: false,
      itens: fixadas.flatMap((c) => items.filter((i) => i.chave === c)),
    },
    { chave: 'precisa', nome: t('shell.list.needsYou'), marca: 'precisa', recolhe: false, itens: need },
    {
      chave: 'trabalhando',
      nome: t('shell.list.workingGroup'),
      marca: 'trabalhando',
      recolhe: false,
      itens: working,
    },
    ...byDepartment,
    { chave: 'agentes', nome: t('shell.list.agents'), marca: null, recolhe: true, itens: withoutDepartment },
    {
      chave: 'canais',
      nome: t('shell.list.channels'),
      marca: null,
      recolhe: false,
      itens: items.filter((i) => !i.agente && !fixadas.includes(i.chave)),
    },
  ]
  return groups.filter((g) => g.itens.length > 0)
}
