import { describe, expect, test } from 'bun:test'
import {
  ITENS_SEM_VOLTA,
  limpaAjustes,
  limpaDadosAgente,
  limpaDadosCargo,
  limpaDadosCofre,
  limpaDadosPessoa,
  permissoesDoItem,
  sugereNomes,
} from './gestao'

describe('the agent can never do more than the person', () => {
  test('each item asks for the permission the screen would ask for', () => {
    expect(permissoesDoItem({ tipo: 'criar_agente', dados: { nome: 'Lia' } })).toEqual(['agentes.criar'])
    expect(
      permissoesDoItem({ tipo: 'alterar_agente', agenteId: 'a', dados: { autonomia: { modo: 'tudo' } } }),
    ).toEqual(['agentes.editar', 'autonomia.gerenciar'])
    expect(permissoesDoItem({ tipo: 'alterar_agente', agenteId: 'a', dados: { maquinaId: 'm' } })).toEqual([
      'agentes.editar',
      'maquinas.gerenciar',
    ])
    expect(permissoesDoItem({ tipo: 'convidar_pessoa', dados: { email: 'a@b.c', cargo: 'member' } })).toEqual(
      ['pessoas.convidar'],
    )
    expect(permissoesDoItem({ tipo: 'apagar_cofre', itemId: 'i', alvo: 'x' })).toEqual(['cofre.gerenciar'])
    expect(permissoesDoItem({ tipo: 'apagar_canal', conversaId: 'c', alvo: 'x' })).toEqual([
      'canais.gerenciar',
    ])
  })

  test('what deletes with no way back is vault, app, machine and channel', () => {
    expect([...ITENS_SEM_VOLTA].sort()).toEqual([
      'apagar_canal',
      'apagar_cofre',
      'apagar_conexao',
      'apagar_maquina',
    ])
  })

  test('nobody becomes owner through management', () => {
    expect(() => limpaDadosPessoa({ cargo: 'owner' })).toThrow('the owner role can only be changed on screen')
    expect(limpaDadosPessoa({ cargo: 'admin' })).toEqual({ cargo: 'admin' })
  })

  test('the vault value, login and site never pass through the agent', () => {
    for (const k of ['valor', 'senha', 'token', 'usuario', 'site'])
      expect(() => limpaDadosCofre({ [k]: 'x' })).toThrow('can only be changed on screen')
    expect(limpaDadosCofre({ agentes: null })).toEqual({ agentes: null })
  })

  test('a team role cannot have a system role name or an invented permission', () => {
    expect(() => limpaDadosCargo({ nome: 'Todos' })).toThrow('system role')
    expect(() => limpaDadosCargo({ permissoes: ['tudo.pode'] })).toThrow('unknown permissions')
  })
})

describe('cleaning what comes from the model', () => {
  test('an unknown agent field is refused', () => {
    expect(() => limpaDadosAgente({ senha: 'x' })).toThrow('cannot be changed here')
    expect(() => limpaAjustes({ sso: {} })).toThrow('cannot be changed here')
  })

  test('partial autonomy: only what came, the rest stays as it is', () => {
    expect(limpaDadosAgente({ autonomia: { modo: 'tudo' } })).toEqual({ autonomia: { modo: 'tudo' } })
  })
})

test('name suggestions: without a draw, in list order and without the ones already used', () => {
  expect(sugereNomes(['seiva'], 2)).toEqual(['Tutu', 'Max'])
})
