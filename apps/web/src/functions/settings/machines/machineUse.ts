import type { Agent, Machine, RegisteredOrder } from '@broto/types'

type Busy = Pick<Agent, 'id' | 'estado'>

export const agentOnScreen = <A extends Busy>(
  machine: Pick<Machine, 'estado' | 'sistema'>,
  agents: A[],
): A | undefined =>
  machine.estado === 'connected' && machine.sistema?.tela
    ? agents.find((a) => a.estado === 'working')
    : undefined

export const lastOrderOf = (orders: RegisteredOrder[] | undefined, agentId: string) =>
  orders
    ?.filter((o) => o.agenteId === agentId)
    .reduce<RegisteredOrder | undefined>((newest, o) => (!newest || o.em > newest.em ? o : newest), undefined)
