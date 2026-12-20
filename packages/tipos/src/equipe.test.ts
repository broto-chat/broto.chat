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
  cargo: 'membro',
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

describe('permissões', () => {
  test('dono e admin têm todas; membro tem o cargo base somado aos cargos do time', () => {
    expect(permissoesDe(membro({ cargo: 'dono' })).size).toBe(TODAS_PERMISSOES.length)
    expect(permissoesDe(membro({ cargo: 'admin' })).size).toBe(TODAS_PERMISSOES.length)
    expect(permissoesDe(membro()).has('custos.ver')).toBe(false)
    const comCargo = permissoesDe(membro({ cargos: ['vendas'] }))
    expect(comCargo.has('custos.ver')).toBe(true)
    expect(comCargo.has('conversas.enviar')).toBe(true)
  })

  test('o cargo base "Todos" pode ser esvaziado e o membro fica sem nada', () => {
    expect(permissoesDe(membro({ todos: [] })).size).toBe(0)
  })
})

describe('exceções por canal', () => {
  test('a da pessoa ganha da dos cargos, que ganha da de todos, que ganha do padrão', () => {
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

  test('entre cargos, permitir ganha de negar', () => {
    const excecoes: ExcecaoCanal[] = [
      { alvo: 'cargo:membro', chamar: 'negar' },
      { alvo: 'cargo:vendas', chamar: 'permitir' },
    ]
    expect(podeNoCanal('chamar', 'p', membro({ cargos: ['vendas'] }), excecoes).pode).toBe(true)
  })

  test('o dono sempre pode, mesmo negado pelo nome', () => {
    const excecoes: ExcecaoCanal[] = [{ alvo: 'pessoa:d', gerenciar: 'negar' }]
    expect(podeNoCanal('gerenciar', 'd', membro({ cargo: 'dono' }), excecoes)).toEqual({
      pode: true,
      por: 'dono',
    })
  })
})

describe('quem cuida e quem decide', () => {
  test('quem cuida: o responsável do agente, senão quem lidera o setor, senão ninguém', () => {
    expect(quemCuida({ responsavelId: 'r', setorId: 's1' }, [setor])).toBe('r')
    expect(quemCuida({ responsavelId: null, setorId: 's1' }, [setor])).toBe('lider')
    expect(quemCuida({ responsavelId: null, setorId: null }, [setor])).toBeNull()
  })

  test('aprova: responsável, líder e substituto do setor ou quem tem a permissão; mais ninguém', () => {
    const a = { responsavelId: 'r', setorId: 's1' }
    const sem = new Set<Permissao>()
    expect(podeAprovar('r', a, [setor], sem)).toBe(true)
    expect(podeAprovar('lider', a, [setor], sem)).toBe(true)
    expect(podeAprovar('sub', a, [setor], sem)).toBe(true)
    expect(podeAprovar('outro', a, [setor], sem)).toBe(false)
    expect(podeAprovar('outro', a, [setor], new Set<Permissao>(['agentes.aprovar']))).toBe(true)
  })

  test('o aviso do pedido de ok vai para os responsáveis, sem repetir; sem nenhum, para todos', () => {
    expect(destinoDoPedido({ responsavelId: 'lider', setorId: 's1' }, [setor])).toEqual(['lider', 'sub'])
    expect(destinoDoPedido({ responsavelId: null, setorId: null }, [setor])).toBeNull()
  })

  test('gerencia o agente quem cuida dele ou quem pode editar agentes ou organizar a equipe', () => {
    const a = { responsavelId: 'r' }
    expect(gerenciaAgente('r', a, new Set())).toBe(true)
    expect(gerenciaAgente('x', a, new Set())).toBe(false)
    expect(gerenciaAgente('x', a, new Set<Permissao>(['agentes.editar']))).toBe(true)
    expect(gerenciaAgente('x', a, new Set<Permissao>(['equipe.organizar']))).toBe(true)
  })

  test('ninguém responde a si mesmo nem fecha um ciclo', () => {
    const agentes = [
      { id: 'a', respondeA: null },
      { id: 'b', respondeA: 'a' },
    ]
    expect(criaCiclo('a', 'a', agentes)).toBe(true)
    expect(criaCiclo('a', 'b', agentes)).toBe(true)
    expect(criaCiclo('b', 'a', agentes)).toBe(false)
  })
})

describe('quem fala com o agente', () => {
  const restrito = { todos: false, cargos: ['vendas'], pessoas: ['escolhida'] }

  test('restrito: só quem cuida, as pessoas e os cargos escolhidos', () => {
    const a = { responsavelId: 'r', quemFala: restrito }
    expect(podeFalar('r', a, membro())).toBe(true)
    expect(podeFalar('escolhida', a, membro())).toBe(true)
    expect(podeFalar('x', a, membro({ cargos: ['vendas'] }))).toBe(true)
    expect(podeFalar('x', a, membro())).toBe(false)
    expect(podeFalar('x', a, membro({ cargo: 'admin' }))).toBe(true)
  })

  test('sem a permissão de conversar com agentes, nem quem foi escolhido fala', () => {
    const a = { responsavelId: 'r', quemFala: restrito }
    expect(podeFalar('escolhida', a, membro({ todos: [] }))).toBe(false)
  })
})

describe('limites por pessoa', () => {
  const l = { ...LIMITES_PADRAO, padrao: 10, porCargo: { membro: 20, vendas: 50 }, porPessoa: { p: 5 } }

  test('vem da pessoa, senão do cargo mais generoso, senão do padrão; o dono não tem limite', () => {
    expect(limiteDe({ id: 'p', cargo: 'membro', cargos: [] }, l)).toEqual({ valor: 5, origem: 'pessoa' })
    expect(limiteDe({ id: 'q', cargo: 'membro', cargos: ['vendas'] }, l)).toEqual({
      valor: 50,
      origem: 'cargo',
    })
    expect(limiteDe({ id: 'q', cargo: 'admin', cargos: [] }, l)).toEqual({ valor: 10, origem: 'padrao' })
    expect(limiteDe({ id: 'p', cargo: 'dono', cargos: [] }, l)).toEqual({ valor: null, origem: 'dono' })
  })

  test('um cargo sem limite ganha dos que têm', () => {
    const semLimite = { ...l, porCargo: { membro: 20, vendas: null } }
    expect(limiteDe({ id: 'q', cargo: 'membro', cargos: ['vendas'] }, semLimite).valor).toBeNull()
  })
})

test('uso por pessoa: pedidos de rotina contam para quem cuida do agente, agentes do mais usado ao menos', () => {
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
