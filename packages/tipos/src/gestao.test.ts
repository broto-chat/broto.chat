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

describe('o agente nunca pode mais do que a pessoa', () => {
  test('cada item pede a permissão que a tela pediria', () => {
    expect(permissoesDoItem({ tipo: 'criar_agente', dados: { nome: 'Lia' } })).toEqual(['agentes.criar'])
    expect(
      permissoesDoItem({ tipo: 'alterar_agente', agenteId: 'a', dados: { autonomia: { modo: 'tudo' } } }),
    ).toEqual(['agentes.editar', 'autonomia.gerenciar'])
    expect(permissoesDoItem({ tipo: 'alterar_agente', agenteId: 'a', dados: { maquinaId: 'm' } })).toEqual([
      'agentes.editar',
      'maquinas.gerenciar',
    ])
    expect(permissoesDoItem({ tipo: 'convidar_pessoa', dados: { email: 'a@b.c', cargo: 'membro' } })).toEqual(
      ['pessoas.convidar'],
    )
    expect(permissoesDoItem({ tipo: 'apagar_cofre', itemId: 'i', alvo: 'x' })).toEqual(['cofre.gerenciar'])
    expect(permissoesDoItem({ tipo: 'apagar_canal', conversaId: 'c', alvo: 'x' })).toEqual([
      'canais.gerenciar',
    ])
  })

  test('o que apaga sem volta é cofre, app, máquina e canal', () => {
    expect([...ITENS_SEM_VOLTA].sort()).toEqual([
      'apagar_canal',
      'apagar_cofre',
      'apagar_conexao',
      'apagar_maquina',
    ])
  })

  test('ninguém vira dono pela gestão', () => {
    expect(() => limpaDadosPessoa({ cargo: 'dono' })).toThrow('the owner role can only be changed on screen')
    expect(limpaDadosPessoa({ cargo: 'admin' })).toEqual({ cargo: 'admin' })
  })

  test('o valor, o login e o site do cofre nunca passam pelo agente', () => {
    for (const k of ['valor', 'senha', 'token', 'usuario', 'site'])
      expect(() => limpaDadosCofre({ [k]: 'x' })).toThrow('can only be changed on screen')
    expect(limpaDadosCofre({ agentes: null })).toEqual({ agentes: null })
  })

  test('cargo do time não pode ter nome de papel do sistema nem permissão inventada', () => {
    expect(() => limpaDadosCargo({ nome: 'Todos' })).toThrow('system role')
    expect(() => limpaDadosCargo({ permissoes: ['tudo.pode'] })).toThrow('unknown permissions')
  })
})

describe('limpeza do que vem do modelo', () => {
  test('campo de agente desconhecido é recusado', () => {
    expect(() => limpaDadosAgente({ senha: 'x' })).toThrow('cannot be changed here')
    expect(() => limpaAjustes({ sso: {} })).toThrow('cannot be changed here')
  })

  test('autonomia em parte: só o que veio, o resto continua como está', () => {
    expect(limpaDadosAgente({ autonomia: { modo: 'tudo' } })).toEqual({ autonomia: { modo: 'tudo' } })
  })
})

test('sugestões de nome: sem sorteio, na ordem da lista e sem os já usados', () => {
  expect(sugereNomes(['seiva'], 2)).toEqual(['Tutu', 'Max'])
})
