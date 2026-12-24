import type { InboxItem } from '@broto/types'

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
