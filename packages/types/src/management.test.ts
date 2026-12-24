import { describe, expect, test } from 'bun:test'
import {
  clearAgentData,
  clearPersonData,
  clearRoleData,
  clearSettings,
  clearVaultData,
  ITEMS_WITHOUT_ROLLBACK,
  itemPermissions,
  suggestNames,
} from './management'

describe('the agent can never do more than the person', () => {
  test('each item asks for the permission the screen would ask for', () => {
    expect(itemPermissions({ tipo: 'criar_agente', dados: { nome: 'Lia' } })).toEqual(['agentes.criar'])
    expect(
      itemPermissions({ tipo: 'alterar_agente', agenteId: 'a', dados: { autonomia: { modo: 'tudo' } } }),
    ).toEqual(['agentes.editar', 'autonomia.gerenciar'])
    expect(itemPermissions({ tipo: 'alterar_agente', agenteId: 'a', dados: { maquinaId: 'm' } })).toEqual([
      'agentes.editar',
      'maquinas.gerenciar',
    ])
    expect(itemPermissions({ tipo: 'convidar_pessoa', dados: { email: 'a@b.c', cargo: 'member' } })).toEqual([
      'pessoas.convidar',
    ])
    expect(itemPermissions({ tipo: 'apagar_cofre', itemId: 'i', alvo: 'x' })).toEqual(['cofre.gerenciar'])
    expect(itemPermissions({ tipo: 'apagar_canal', conversaId: 'c', alvo: 'x' })).toEqual([
      'canais.gerenciar',
    ])
  })

  test('what deletes with no way back is vault, app, machine and channel', () => {
    expect([...ITEMS_WITHOUT_ROLLBACK].sort()).toEqual([
      'apagar_canal',
      'apagar_cofre',
      'apagar_conexao',
      'apagar_maquina',
    ])
  })

  test('nobody becomes owner through management', () => {
    expect(() => clearPersonData({ cargo: 'owner' })).toThrow('the owner role can only be changed on screen')
    expect(clearPersonData({ cargo: 'admin' })).toEqual({ cargo: 'admin' })
  })

  test('the vault value, login and site never pass through the agent', () => {
    for (const k of ['valor', 'senha', 'token', 'usuario', 'site'])
      expect(() => clearVaultData({ [k]: 'x' })).toThrow('can only be changed on screen')
    expect(clearVaultData({ agentes: null })).toEqual({ agentes: null })
  })

  test('a team role cannot have a system role name or an invented permission', () => {
    expect(() => clearRoleData({ nome: 'Todos' })).toThrow('system role')
    expect(() => clearRoleData({ permissoes: ['tudo.pode'] })).toThrow('unknown permissions')
  })
})

describe('cleaning what comes from the model', () => {
  test('an unknown agent field is refused', () => {
    expect(() => clearAgentData({ senha: 'x' })).toThrow('cannot be changed here')
    expect(() => clearSettings({ sso: {} })).toThrow('cannot be changed here')
  })

  test('effort takes the new values and converts the old ones', () => {
    for (const [sent, saved] of [
      ['low', 'low'],
      ['medium', 'medium'],
      ['high', 'high'],
      ['baixo', 'low'],
      ['medio', 'medium'],
      ['alto', 'high'],
    ] as const)
      expect(clearAgentData({ esforco: sent })).toEqual({ esforco: saved })
    for (const wrong of ['maximo', '', null, 3])
      expect(() => clearAgentData({ esforco: wrong })).toThrow('esforco: one of low, medium, high')
  })

  test('partial autonomy: only what came, the rest stays as it is', () => {
    expect(clearAgentData({ autonomia: { modo: 'tudo' } })).toEqual({ autonomia: { modo: 'tudo' } })
  })
})

test('name suggestions: without a draw, in list order and without the ones already used', () => {
  expect(suggestNames(['seiva'], 2)).toEqual(['Tutu', 'Max'])
})
