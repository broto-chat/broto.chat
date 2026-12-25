import { expect, test } from 'bun:test'
import { redoableReply } from './redoable'

const ctx: Parameters<typeof redoableReply>[4] = { cargo: 'owner', setores: [], permissoes: [] } as never
const agent = {
  id: 'a',
  arquivado: false,
  responsavelId: 'ana',
  quemFala: { todos: true, cargos: [], pessoas: [] },
}
const agents = [agent]
const messages = [
  { id: '1', autorTipo: 'person' as const, autorId: 'ana' },
  { id: '2', autorTipo: 'agent' as const, autorId: 'a' },
]
const channel = { tipo: 'channel' as const, agenteId: null, arquivada: false }

test('the redo button shows to whoever asked', () => {
  expect(redoableReply('ana', channel, messages, agents, ctx)).toBe('2')
  expect(redoableReply('bia', channel, messages, agents, ctx)).toBeNull()
})

test('the redo button hides where the server would refuse', () => {
  expect(redoableReply('ana', { ...channel, arquivada: true }, messages, agents, ctx)).toBeNull()
  expect(redoableReply('ana', channel, messages, [{ ...agent, arquivado: true }], ctx)).toBeNull()
})
