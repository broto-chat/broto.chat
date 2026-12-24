import { describe, expect, test } from 'bun:test'
import {
  ALL_DEFAULT_PERMISSIONS,
  ALL_PERMISSIONS,
  type ChannelException,
  canApprove,
  canInChannel,
  canSpeak,
  createCycle,
  DEFAULT_LIMITS,
  type Department,
  limitOf,
  manageAgent,
  type Permission,
  type PermissionContext,
  permissionsOf,
  requestDestination,
  type TeamRole,
  usageSumByPerson,
  whoHandles,
} from './team'

const sales: TeamRole = {
  id: 'vendas',
  workspaceId: 'w',
  nome: 'Vendas',
  cor: 'ouro',
  descricao: '',
  permissoes: ['custos.ver'],
  criadoEm: 0,
}

const member = (extra: Partial<PermissionContext> = {}): PermissionContext => ({
  cargo: 'member',
  cargos: [],
  todos: ALL_DEFAULT_PERMISSIONS,
  cargosTime: [sales],
  ...extra,
})

const department: Department = {
  id: 's1',
  workspaceId: 'w',
  nome: 'Vendas',
  cor: 'ouro',
  responsavelId: 'lider',
  substitutoId: 'sub',
  supervisorId: null,
  autonomia: { modo: null, regras: [], temporario: null },
  ordem: 0,
  criadoEm: 0,
}

describe('permissions', () => {
  test('owner and admin have all; a member has the base role added to the team roles', () => {
    expect(permissionsOf(member({ cargo: 'owner' })).size).toBe(ALL_PERMISSIONS.length)
    expect(permissionsOf(member({ cargo: 'admin' })).size).toBe(ALL_PERMISSIONS.length)
    expect(permissionsOf(member()).has('custos.ver')).toBe(false)
    const withRole = permissionsOf(member({ cargos: ['vendas'] }))
    expect(withRole.has('custos.ver')).toBe(true)
    expect(withRole.has('conversas.enviar')).toBe(true)
  })

  test('the base role "Everyone" can be emptied and the member is left with nothing', () => {
    expect(permissionsOf(member({ todos: [] })).size).toBe(0)
  })
})

describe('exceptions per channel', () => {
  test('the person one beats the roles one, which beats the everyone one, which beats the default', () => {
    const c = member({ cargos: ['vendas'] })
    const exceptions: ChannelException[] = [
      { alvo: 'todos', enviar: 'negar' },
      { alvo: 'cargo:vendas', enviar: 'permitir' },
      { alvo: 'pessoa:p1', enviar: 'negar' },
    ]
    expect(canInChannel('enviar', 'p1', c, exceptions)).toEqual({ pode: false, por: 'pessoa' })
    expect(canInChannel('enviar', 'p2', c, exceptions)).toEqual({ pode: true, por: 'cargo' })
    expect(canInChannel('enviar', 'p2', member(), exceptions)).toEqual({ pode: false, por: 'todos' })
    expect(canInChannel('enviar', 'p2', member(), [])).toEqual({ pode: true, por: 'padrao' })
  })

  test('between roles, allow beats deny', () => {
    const exceptions: ChannelException[] = [
      { alvo: 'cargo:membro', chamar: 'negar' },
      { alvo: 'cargo:vendas', chamar: 'permitir' },
    ]
    expect(canInChannel('chamar', 'p', member({ cargos: ['vendas'] }), exceptions).pode).toBe(true)
  })

  test('the owner can always, even when denied by name', () => {
    const exceptions: ChannelException[] = [{ alvo: 'pessoa:d', gerenciar: 'negar' }]
    expect(canInChannel('gerenciar', 'd', member({ cargo: 'owner' }), exceptions)).toEqual({
      pode: true,
      por: 'dono',
    })
  })
})

describe('who takes care and who decides', () => {
  test('who takes care: the agent owner, otherwise whoever leads the department, otherwise nobody', () => {
    expect(whoHandles({ responsavelId: 'r', setorId: 's1' }, [department])).toBe('r')
    expect(whoHandles({ responsavelId: null, setorId: 's1' }, [department])).toBe('lider')
    expect(whoHandles({ responsavelId: null, setorId: null }, [department])).toBeNull()
  })

  test('approves: owner, leader and deputy of the department or whoever has the permission; nobody else', () => {
    const a = { responsavelId: 'r', setorId: 's1' }
    const without = new Set<Permission>()
    expect(canApprove('r', a, [department], without)).toBe(true)
    expect(canApprove('lider', a, [department], without)).toBe(true)
    expect(canApprove('sub', a, [department], without)).toBe(true)
    expect(canApprove('outro', a, [department], without)).toBe(false)
    expect(canApprove('outro', a, [department], new Set<Permission>(['agentes.aprovar']))).toBe(true)
  })

  test('the ok request notice goes to the owners, without repeating; with none, to everyone', () => {
    expect(requestDestination({ responsavelId: 'lider', setorId: 's1' }, [department])).toEqual([
      'lider',
      'sub',
    ])
    expect(requestDestination({ responsavelId: null, setorId: null }, [department])).toBeNull()
  })

  test('whoever takes care of the agent, or can edit agents or organize the team, manages it', () => {
    const a = { responsavelId: 'r' }
    expect(manageAgent('r', a, new Set())).toBe(true)
    expect(manageAgent('x', a, new Set())).toBe(false)
    expect(manageAgent('x', a, new Set<Permission>(['agentes.editar']))).toBe(true)
    expect(manageAgent('x', a, new Set<Permission>(['equipe.organizar']))).toBe(true)
  })

  test('nobody reports to themselves or closes a cycle', () => {
    const agents = [
      { id: 'a', respondeA: null },
      { id: 'b', respondeA: 'a' },
    ]
    expect(createCycle('a', 'a', agents)).toBe(true)
    expect(createCycle('a', 'b', agents)).toBe(true)
    expect(createCycle('b', 'a', agents)).toBe(false)
  })
})

describe('who talks to the agent', () => {
  const restricted = { todos: false, cargos: ['vendas'], pessoas: ['escolhida'] }

  test('restricted: only whoever takes care, the people and the chosen roles', () => {
    const a = { responsavelId: 'r', quemFala: restricted }
    expect(canSpeak('r', a, member())).toBe(true)
    expect(canSpeak('escolhida', a, member())).toBe(true)
    expect(canSpeak('x', a, member({ cargos: ['vendas'] }))).toBe(true)
    expect(canSpeak('x', a, member())).toBe(false)
    expect(canSpeak('x', a, member({ cargo: 'admin' }))).toBe(true)
  })

  test('without the permission to talk to agents, not even the chosen ones can speak', () => {
    const a = { responsavelId: 'r', quemFala: restricted }
    expect(canSpeak('escolhida', a, member({ todos: [] }))).toBe(false)
  })
})

describe('limits per person', () => {
  const l = { ...DEFAULT_LIMITS, padrao: 10, porCargo: { membro: 20, vendas: 50 }, porPessoa: { p: 5 } }

  test('comes from the person, otherwise the most generous role, otherwise the default; the owner has no limit', () => {
    expect(limitOf({ id: 'p', cargo: 'member', cargos: [] }, l)).toEqual({ valor: 5, origem: 'pessoa' })
    expect(limitOf({ id: 'q', cargo: 'member', cargos: ['vendas'] }, l)).toEqual({
      valor: 50,
      origem: 'cargo',
    })
    expect(limitOf({ id: 'q', cargo: 'admin', cargos: [] }, l)).toEqual({ valor: 10, origem: 'padrao' })
    expect(limitOf({ id: 'p', cargo: 'owner', cargos: [] }, l)).toEqual({ valor: null, origem: 'dono' })
  })

  test('a role with no limit beats the ones that have one', () => {
    const withoutLimit = { ...l, porCargo: { membro: 20, vendas: null } }
    expect(limitOf({ id: 'q', cargo: 'member', cargos: ['vendas'] }, withoutLimit).valor).toBeNull()
  })
})

test('usage per person: routine requests count for whoever takes care of the agent, agents from most to least used', () => {
  const usage = usageSumByPerson(
    [
      { agenteId: 'a', pessoaId: 'p', tokensEntrada: 1, tokensSaida: 1 },
      { agenteId: 'b', pessoaId: null, tokensEntrada: 1, tokensSaida: 1 },
      { agenteId: 'b', pessoaId: 'p', tokensEntrada: 1, tokensSaida: 1 },
      { agenteId: 'c', pessoaId: null, tokensEntrada: 1, tokensSaida: 1 },
    ],
    () => 2,
    (agentId) => (agentId === 'b' ? 'p' : null),
  )
  expect(usage).toEqual([
    {
      pessoaId: 'p',
      pedidos: 3,
      gasto: 6,
      agentes: [
        { agenteId: 'b', pedidos: 2 },
        { agenteId: 'a', pedidos: 1 },
      ],
    },
  ])
})
