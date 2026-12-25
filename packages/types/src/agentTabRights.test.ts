import { describe, expect, test } from 'bun:test'
import { agentTabRights, type Permission } from './team'

const agent = {
  id: 'a',
  responsavelId: 'owner',
  quemFala: { todos: true, cargos: [], pessoas: [] },
  acessos: {},
}
const context = (permissions: Permission[]) => ({
  cargo: 'member' as const,
  cargos: [],
  todos: permissions,
  cargosTime: [],
})
const rights = (permissions: Permission[], a: Parameters<typeof agentTabRights>[1] = agent) =>
  agentTabRights('me', a, context(permissions), new Set(permissions), null)

describe('agent profile tabs for someone who does not manage the agent', () => {
  test('memory follows the permission to review', () => {
    expect(rights(['memoria.revisar']).memory).toBe(true)
    expect(rights([]).memory).toBe(false)
  })

  test('organizing follows the permission to edit agents', () => {
    expect(rights(['agentes.editar']).organize).toBe(true)
    expect(rights(['memoria.revisar']).organize).toBe(false)
  })

  test('routines need the permission and being able to talk to the agent', () => {
    expect(rights(['rotinas.criar', 'agentes.conversar']).routines).toBe(true)
    expect(rights(['agentes.conversar']).routines).toBe(false)
    expect(rights(['rotinas.criar']).routines).toBe(false)
  })

  test('an agent with management access needs team settings', () => {
    const managing = { ...agent, acessos: { gestao: 'escrever' as const } }
    const all: Permission[] = ['memoria.revisar', 'agentes.editar', 'rotinas.criar', 'agentes.conversar']
    expect(rights(all, managing)).toEqual({ memory: false, organize: false, routines: false })
    expect(rights([...all, 'workspace.ajustes'], managing)).toEqual({
      memory: true,
      organize: true,
      routines: true,
    })
  })
})
