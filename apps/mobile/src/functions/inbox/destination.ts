import type { Approval, InboxItem } from '@broto/types'

export type Destination =
  | { kind: 'conversation'; id: string }
  | { kind: 'task'; id: string }
  | { kind: 'here' }
  | { kind: 'computer'; hint: 'inbox.opensOnComputer' | 'inbox.answerOnComputer' }

const OPENS_ON_COMPUTER: Destination = { kind: 'computer', hint: 'inbox.opensOnComputer' }

export function canDecideHere(approval: Approval | undefined): approval is Approval {
  return approval?.estado === 'pending' && !approval.reservada && approval.ferramenta !== 'perguntar'
}

export function destination(item: Pick<InboxItem, 'alvo'>, approvals: Approval[]): Destination {
  const target = item.alvo
  switch (target.tela) {
    case 'conversa':
      return { kind: 'conversation', id: target.conversaId }
    case 'tarefa':
      return target.tarefaId ? { kind: 'task', id: target.tarefaId } : OPENS_ON_COMPUTER
    case 'aprovar': {
      const approval = approvals.find((a) => a.id === target.aprovacaoId)
      if (approval?.conversaId) return { kind: 'conversation', id: approval.conversaId }
      if (canDecideHere(approval)) return { kind: 'here' }
      return { kind: 'computer', hint: 'inbox.answerOnComputer' }
    }
    case 'entrega':
    case 'wiki':
    case 'servidor':
    case 'operacao':
      return OPENS_ON_COMPUTER
  }
}
