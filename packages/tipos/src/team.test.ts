import { describe, expect, test } from 'bun:test'
import {
  type CargoTime,
  type ContextoPermissao,
  criaCiclo,
  destinoDoPedido,
  type ExcecaoCanal,
  gerenciaAgente,
  LIMITES_PADRAO,
  limiteDe,
  PERMISSOES_TODOS_PADRAO,
  type Permissao,
  permissoesDe,
  podeAprovar,
  podeFalar,
  podeNoCanal,
  quemCuida,
  type Setor,
  somaUsoPorPessoa,
  TODAS_PERMISSOES,
} from './equipe'

const vendas: CargoTime = {
  id: 'vendas',
  workspaceId: 'w',
  nome: 'Vendas',
  cor: 'ouro',
  descricao: '',
  permissoes: ['custos.ver'],
  criadoEm: 0,
}

const membro = (extra: Partial<ContextoPermissao> = {}): ContextoPermissao => ({
  cargo: 'member',
  cargos: [],
  todos: PERMISSOES_TODOS_PADRAO,
  cargosTime: [vendas],
  ...extra,
})

const setor: Setor = {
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
    expect(permissoesDe(membro({ cargo: 'owner' })).size).toBe(TODAS_PERMISSOES.length)
    expect(permissoesDe(membro({ cargo: 'admin' })).size).toBe(TODAS_PERMISSOES.length)
    expect(permissoesDe(membro()).has('custos.ver')).toBe(false)
    const comCargo = permissoesDe(membro({ cargos: ['vendas'] }))
    expect(comCargo.has('custos.ver')).toBe(true)
    expect(comCargo.has('conversas.enviar')).toBe(true)
  })

  test('the base role "Everyone" can be emptied and the member is left with nothing', () => {
    expect(permissoesDe(membro({ todos: [] })).size).toBe(0)
  })
})

describe('exceptions per channel', () => {
  test('the person one beats the roles one, which beats the everyone one, which beats the default', () => {
    const c = membro({ cargos: ['vendas'] })
    const excecoes: ExcecaoCanal[] = [
      { alvo: 'todos', enviar: 'negar' },
      { alvo: 'cargo:vendas', enviar: 'permitir' },
      { alvo: 'pessoa:p1', enviar: 'negar' },
    ]
    expect(podeNoCanal('enviar', 'p1', c, excecoes)).toEqual({ pode: false, por: 'pessoa' })
    expect(podeNoCanal('enviar', 'p2', c, excecoes)).toEqual({ pode: true, por: 'cargo' })
    expect(podeNoCanal('enviar', 'p2', membro(), excecoes)).toEqual({ pode: false, por: 'todos' })
    expect(podeNoCanal('enviar', 'p2', membro(), [])).toEqual({ pode: true, por: 'padrao' })
  })

  test('between roles, allow beats deny', () => {
    const excecoes: ExcecaoCanal[] = [
      { alvo: 'cargo:membro', chamar: 'negar' },
      { alvo: 'cargo:vendas', chamar: 'permitir' },
    ]
    expect(podeNoCanal('chamar', 'p', membro({ cargos: ['vendas'] }), excecoes).pode).toBe(true)
  })

  test('the owner can always, even when denied by name', () => {
    const excecoes: ExcecaoCanal[] = [{ alvo: 'pessoa:d', gerenciar: 'negar' }]
    expect(podeNoCanal('gerenciar', 'd', membro({ cargo: 'owner' }), excecoes)).toEqual({
      pode: true,
      por: 'dono',
    })
  })
})

describe('who takes care and who decides', () => {
  test('who takes care: the agent owner, otherwise whoever leads the department, otherwise nobody', () => {
    expect(quemCuida({ responsavelId: 'r', setorId: 's1' }, [setor])).toBe('r')
    expect(quemCuida({ responsavelId: null, setorId: 's1' }, [setor])).toBe('lider')
    expect(quemCuida({ responsavelId: null, setorId: null }, [setor])).toBeNull()
  })

  test('approves: owner, leader and deputy of the department or whoever has the permission; nobody else', () => {
    const a = { responsavelId: 'r', setorId: 's1' }
    const sem = new Set<Permissao>()
    expect(podeAprovar('r', a, [setor], sem)).toBe(true)
    expect(podeAprovar('lider', a, [setor], sem)).toBe(true)
    expect(podeAprovar('sub', a, [setor], sem)).toBe(true)
    expect(podeAprovar('outro', a, [setor], sem)).toBe(false)
    expect(podeAprovar('outro', a, [setor], new Set<Permissao>(['agentes.aprovar']))).toBe(true)
  })

  test('the ok request notice goes to the owners, without repeating; with none, to everyone', () => {
    expect(destinoDoPedido({ responsavelId: 'lider', setorId: 's1' }, [setor])).toEqual(['lider', 'sub'])
    expect(destinoDoPedido({ responsavelId: null, setorId: null }, [setor])).toBeNull()
  })

  test('whoever takes care of the agent, or can edit agents or organize the team, manages it', () => {
    const a = { responsavelId: 'r' }
    expect(gerenciaAgente('r', a, new Set())).toBe(true)
    expect(gerenciaAgente('x', a, new Set())).toBe(false)
    expect(gerenciaAgente('x', a, new Set<Permissao>(['agentes.editar']))).toBe(true)
    expect(gerenciaAgente('x', a, new Set<Permissao>(['equipe.organizar']))).toBe(true)
  })

  test('nobody reports to themselves or closes a cycle', () => {
    const agentes = [
      { id: 'a', respondeA: null },
      { id: 'b', respondeA: 'a' },
    ]
    expect(criaCiclo('a', 'a', agentes)).toBe(true)
    expect(criaCiclo('a', 'b', agentes)).toBe(true)
    expect(criaCiclo('b', 'a', agentes)).toBe(false)
  })
})

describe('who talks to the agent', () => {
  const restrito = { todos: false, cargos: ['vendas'], pessoas: ['escolhida'] }

  test('restricted: only whoever takes care, the people and the chosen roles', () => {
    const a = { responsavelId: 'r', quemFala: restrito }
    expect(podeFalar('r', a, membro())).toBe(true)
    expect(podeFalar('escolhida', a, membro())).toBe(true)
    expect(podeFalar('x', a, membro({ cargos: ['vendas'] }))).toBe(true)
    expect(podeFalar('x', a, membro())).toBe(false)
    expect(podeFalar('x', a, membro({ cargo: 'admin' }))).toBe(true)
  })

  test('without the permission to talk to agents, not even the chosen ones can speak', () => {
    const a = { responsavelId: 'r', quemFala: restrito }
    expect(podeFalar('escolhida', a, membro({ todos: [] }))).toBe(false)
  })
})

describe('limits per person', () => {
  const l = { ...LIMITES_PADRAO, padrao: 10, porCargo: { membro: 20, vendas: 50 }, porPessoa: { p: 5 } }

  test('comes from the person, otherwise the most generous role, otherwise the default; the owner has no limit', () => {
    expect(limiteDe({ id: 'p', cargo: 'member', cargos: [] }, l)).toEqual({ valor: 5, origem: 'pessoa' })
    expect(limiteDe({ id: 'q', cargo: 'member', cargos: ['vendas'] }, l)).toEqual({
      valor: 50,
      origem: 'cargo',
    })
    expect(limiteDe({ id: 'q', cargo: 'admin', cargos: [] }, l)).toEqual({ valor: 10, origem: 'padrao' })
    expect(limiteDe({ id: 'p', cargo: 'owner', cargos: [] }, l)).toEqual({ valor: null, origem: 'dono' })
  })

  test('a role with no limit beats the ones that have one', () => {
    const semLimite = { ...l, porCargo: { membro: 20, vendas: null } }
    expect(limiteDe({ id: 'q', cargo: 'member', cargos: ['vendas'] }, semLimite).valor).toBeNull()
  })
})

test('usage per person: routine requests count for whoever takes care of the agent, agents from most to least used', () => {
  const uso = somaUsoPorPessoa(
    [
      { agenteId: 'a', pessoaId: 'p', tokensEntrada: 1, tokensSaida: 1 },
      { agenteId: 'b', pessoaId: null, tokensEntrada: 1, tokensSaida: 1 },
      { agenteId: 'b', pessoaId: 'p', tokensEntrada: 1, tokensSaida: 1 },
      { agenteId: 'c', pessoaId: null, tokensEntrada: 1, tokensSaida: 1 },
    ],
    () => 2,
    (agenteId) => (agenteId === 'b' ? 'p' : null),
  )
  expect(uso).toEqual([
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
