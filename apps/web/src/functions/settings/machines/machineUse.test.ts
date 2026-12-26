import { expect, test } from 'bun:test'
import type { Machine, RegisteredOrder } from '@broto/types'
import { agentOnScreen, lastOrderOf } from './machineUse'

const system = { tela: true } as NonNullable<Machine['sistema']>
const agents = [
  { id: 'a', estado: 'idle' as const },
  { id: 'b', estado: 'working' as const },
]
const order = (em: number, agentId: string | null): RegisteredOrder => ({
  em,
  agenteId: agentId,
  tipo: 'exec',
  resumo: `order ${em}`,
  ok: true,
  erro: null,
  ms: 1,
})

test('only a connected machine with a screen shows who is working on it', () => {
  expect(agentOnScreen({ estado: 'connected', sistema: system }, agents)?.id).toBe('b')
  expect(agentOnScreen({ estado: 'disconnected', sistema: system }, agents)).toBeUndefined()
  expect(agentOnScreen({ estado: 'connected', sistema: { ...system, tela: false } }, agents)).toBeUndefined()
  expect(agentOnScreen({ estado: 'connected', sistema: system }, agents.slice(0, 1))).toBeUndefined()
})

test('the last order is the newest one of that agent, whatever the order of the list', () => {
  const orders = [order(1, 'b'), order(9, 'a'), order(5, 'b'), order(3, 'b')]
  expect(lastOrderOf(orders, 'b')?.em).toBe(5)
  expect(lastOrderOf(orders, 'z')).toBeUndefined()
  expect(lastOrderOf(undefined, 'b')).toBeUndefined()
})
