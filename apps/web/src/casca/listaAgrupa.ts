import type { Agent, Conversation, Department, InboxItem } from '@broto/types'
import { t } from '../comum/i18n'

export interface ItemDaLista {
  chave: string
  agente?: Agent
  conversa?: Conversation
}

export interface Grupo<T> {
  chave: string
  nome: string
  marca: 'precisa' | 'trabalhando' | null
  recolhe: boolean
  itens: T[]
}

export type Pedido = 'aprovacao' | 'proposta' | 'pergunta' | 'revisao' | 'falha'

const ORDEM_DOS_PEDIDOS: readonly Pedido[] = ['aprovacao', 'pergunta', 'proposta', 'revisao', 'falha']

export function pedidosPorAgente(
  itens: readonly InboxItem[] | undefined,
  aprovacoes: readonly { agenteId: string }[],
): Map<string, Pedido> {
  const pedidos = new Map<string, Pedido>()
  const marca = (agente: string, tipo: Pedido) => {
    const antes = pedidos.get(agente)
    if (!antes || ORDEM_DOS_PEDIDOS.indexOf(tipo) < ORDEM_DOS_PEDIDOS.indexOf(antes))
      pedidos.set(agente, tipo)
  }
  for (const a of aprovacoes) marca(a.agenteId, 'aprovacao')
  for (const i of itens ?? [])
    if (i.pendente && i.agenteId && (ORDEM_DOS_PEDIDOS as readonly string[]).includes(i.tipo))
      marca(i.agenteId, i.tipo as Pedido)
  return pedidos
}

export function agrupaLateral<T extends ItemDaLista>(
  itens: readonly T[],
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
): Grupo<T>[] {
  const agentes = itens.filter((i) => i.agente && !fixadas.includes(i.chave))
  const precisam = agentes.filter((i) => pedidos.has(i.chave))
  const trabalhando = agentes.filter((i) => !pedidos.has(i.chave) && ocupados.has(i.chave))
  const resto = agentes.filter((i) => !pedidos.has(i.chave) && !ocupados.has(i.chave))
  const porSetor = [...setores]
    .sort((x, y) => x.ordem - y.ordem)
    .map((s) => ({
      chave: s.id,
      nome: s.nome,
      marca: null,
      recolhe: true,
      itens: resto.filter((i) => i.agente?.setorId === s.id),
    }))
  const semSetor = resto.filter((i) => !setores.some((s) => s.id === i.agente?.setorId))
  const grupos: Grupo<T>[] = [
    {
      chave: 'fixadas',
      nome: t('shell.list.pinned'),
      marca: null,
      recolhe: false,
      itens: fixadas.flatMap((c) => itens.filter((i) => i.chave === c)),
    },
    { chave: 'precisa', nome: t('shell.list.needsYou'), marca: 'precisa', recolhe: false, itens: precisam },
    {
      chave: 'trabalhando',
      nome: t('shell.list.workingGroup'),
      marca: 'trabalhando',
      recolhe: false,
      itens: trabalhando,
    },
    ...porSetor,
    { chave: 'agentes', nome: t('shell.list.agents'), marca: null, recolhe: true, itens: semSetor },
    {
      chave: 'canais',
      nome: t('shell.list.channels'),
      marca: null,
      recolhe: false,
      itens: itens.filter((i) => !i.agente && !fixadas.includes(i.chave)),
    },
  ]
  return grupos.filter((g) => g.itens.length > 0)
}
