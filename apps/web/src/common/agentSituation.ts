import type { Agent } from '@broto/types'
import type { Key } from './i18n'
import type { RequestsRequestRecord } from './requests'

export type Tom = 'atencao' | 'ao-vivo' | 'erro' | 'quieto'

export interface Situation {
  tom: Tom
  chave: Key
  titulo?: string
}

const OF_REQUEST: Record<Exclude<RequestsRequestRecord, 'falha'>, Key> = {
  aprovacao: 'team.status.needsOk',
  pergunta: 'team.status.needsAnswer',
  proposta: 'team.status.hasProposal',
  revisao: 'team.status.needsReview',
}

export function agentSituation(
  a: Agent,
  request: RequestsRequestRecord | undefined,
  title?: string,
): Situation {
  if (a.pausado) return { tom: 'quieto', chave: 'team.status.paused' }
  if (request && request !== 'falha') return { tom: 'atencao', chave: OF_REQUEST[request] }
  if (a.estado === 'working' || a.estado === 'thinking')
    return title
      ? { tom: 'ao-vivo', chave: 'team.status.workingOn', titulo: title }
      : { tom: 'ao-vivo', chave: 'team.status.working' }
  if (request === 'falha' || a.estado === 'failed') return { tom: 'erro', chave: 'team.status.failed' }
  if (a.estado === 'sleeping') return { tom: 'quieto', chave: 'team.status.sleeping' }
  return { tom: 'quieto', chave: 'team.status.available' }
}
