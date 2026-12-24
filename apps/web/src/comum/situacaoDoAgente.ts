import type { Agent } from '@broto/types'
import type { Chave } from './i18n'
import type { Pedido } from './pedidos'

export type Tom = 'atencao' | 'ao-vivo' | 'erro' | 'quieto'

export interface Situacao {
  tom: Tom
  chave: Chave
  titulo?: string
}

const DO_PEDIDO: Record<Exclude<Pedido, 'falha'>, Chave> = {
  aprovacao: 'team.status.needsOk',
  pergunta: 'team.status.needsAnswer',
  proposta: 'team.status.hasProposal',
  revisao: 'team.status.needsReview',
}

export function situacaoDoAgente(a: Agent, pedido: Pedido | undefined, titulo?: string): Situacao {
  if (a.pausado) return { tom: 'quieto', chave: 'team.status.paused' }
  if (pedido && pedido !== 'falha') return { tom: 'atencao', chave: DO_PEDIDO[pedido] }
  if (a.estado === 'working' || a.estado === 'thinking')
    return titulo
      ? { tom: 'ao-vivo', chave: 'team.status.workingOn', titulo }
      : { tom: 'ao-vivo', chave: 'team.status.working' }
  if (pedido === 'falha' || a.estado === 'failed') return { tom: 'erro', chave: 'team.status.failed' }
  if (a.estado === 'sleeping') return { tom: 'quieto', chave: 'team.status.sleeping' }
  return { tom: 'quieto', chave: 'team.status.available' }
}
