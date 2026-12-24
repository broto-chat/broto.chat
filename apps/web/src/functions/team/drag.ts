import type { Agent } from '@broto/types'

const TYPE = 'application/x-broto-equipe'

export type Drag = { tipo: 'agent' | 'setor'; id: string }

type Change = { responsavelId: string | null } | { setorId: string | null }

export const hasDrag = (data: Pick<DataTransfer, 'types'>) => data.types.includes(TYPE)

export const setDrag = (data: Pick<DataTransfer, 'setData'>, a: Drag) => data.setData(TYPE, JSON.stringify(a))

export function getDrag(data: Pick<DataTransfer, 'getData'>): Drag | null {
  try {
    return JSON.parse(data.getData(TYPE)) as Drag
  } catch {
    return null
  }
}

export const isAgent = (a: Drag) => a.tipo === 'agent'

export function agentToChange<A extends Pick<Agent, 'id' | 'responsavelId' | 'setorId'>>(
  a: Drag,
  change: Change,
  agents: A[],
): A | null {
  const agent = isAgent(a) ? agents.find((x) => x.id === a.id) : undefined
  if (!agent) return null
  const same =
    'setorId' in change ? agent.setorId === change.setorId : agent.responsavelId === change.responsavelId
  return same ? null : agent
}
