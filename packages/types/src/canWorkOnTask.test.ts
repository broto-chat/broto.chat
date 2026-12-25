import { expect, test } from 'bun:test'
import { canWorkOnTask, type PermissionContext } from './team'

const member: PermissionContext = {
  cargo: 'member',
  cargos: [],
  cargosTime: [],
  todos: ['rotinas.criar', 'agentes.conversar'],
}
const closed = { responsavelId: null, quemFala: { todos: false, pessoas: [], cargos: [] } }

test('a task needs the permission and, with an agent, the right to talk to it', () => {
  expect(canWorkOnTask('p', null, member)).toBe(true)
  expect(canWorkOnTask('p', { ...closed, quemFala: { todos: true, pessoas: [], cargos: [] } }, member)).toBe(
    true,
  )
  expect(canWorkOnTask('p', closed, member)).toBe(false)
  expect(canWorkOnTask('p', closed, { ...member, cargo: 'owner' })).toBe(true)
  expect(canWorkOnTask('p', null, { ...member, todos: ['agentes.conversar'] })).toBe(false)
})
