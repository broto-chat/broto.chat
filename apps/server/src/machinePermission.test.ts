import { describe, expect, test } from 'bun:test'
import type { Order } from '@broto/types'
import { commandOf, PermissionNotices } from './machinePermission'

const click: Order = { tipo: 'mouse', agente: 'a1', acao: 'clicar', x: 10, y: 20 }

describe('PermissionNotices', () => {
  test('a missing permission becomes a notice with the agent and the command', () => {
    const n = new PermissionNotices().notice('m1', click, 'acessibilidade', 1000)
    expect(n).toEqual({
      tipo: 'permissao_maquina',
      maquinaId: 'm1',
      agenteId: 'a1',
      permissao: 'acessibilidade',
      comando: 'mouse clicar',
      em: 1000,
    })
  })

  test('the same machine and permission notice at most once a minute', () => {
    const p = new PermissionNotices()
    expect(p.notice('m1', click, 'acessibilidade', 0)).not.toBeNull()
    expect(p.notice('m1', click, 'acessibilidade', 30_000)).toBeNull()
    expect(p.notice('m1', click, 'tela', 30_000)).not.toBeNull()
    expect(p.notice('m2', click, 'acessibilidade', 30_000)).not.toBeNull()
    expect(p.notice('m1', click, 'acessibilidade', 61_000)).not.toBeNull()
  })

  test('an order without an agent does not notify', () => {
    expect(new PermissionNotices().notice('m1', { tipo: 'saude' } as Order, 'tela', 0)).toBeNull()
  })

  test('the command names the order and its action', () => {
    expect(commandOf({ tipo: 'tela', agente: 'a1' })).toBe('tela')
    expect(commandOf(click)).toBe('mouse clicar')
  })
})
