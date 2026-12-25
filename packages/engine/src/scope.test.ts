import { describe, expect, test } from 'bun:test'
import { type Access, TOOL_GROUPS } from '@broto/types'
import { applyReductions, engineAccess, engineScope } from './scope'
import { available } from './tools'

const ORDER: Record<Access, number> = { none: 0, read: 1, write: 2 }
const ACCESSES: Access[] = ['none', 'read', 'write']

const agent = (accesses: Record<string, Access> = {}, machineId: string | null = 'm1') => ({
  id: 'ag1',
  acessos: accesses,
  maquinaId: machineId,
})

describe('conversation scope in the engine', () => {
  test('a group with no ticked value cannot, even with a default in the type', () => {
    // web tem padrão "read" em TOOL_GROUPS, mas o motor só dá o que está marcado
    const e = engineScope(agent({ arquivos: 'write' }), null, {})
    expect(e.pode.map((i) => i.grupo)).toEqual(['arquivos'])
    expect(e.naoPode.find((i) => i.grupo === 'web')?.motivo).toBe('desligado-no-agente')
  })

  test('without a machine there is no screen or browser', () => {
    const e = engineScope(agent({ computador: 'write' }, null), null, {})
    expect(e.pode.map((i) => i.grupo)).not.toContain('computador')
    expect(applyReductions(agent({ computador: 'write' }, null), null, {}).acessos.computador).toBe('none')
  })

  test('without a machine the scope says why', () => {
    const reason = (accesses: Record<string, Access>, machineId: string | null) =>
      engineScope(agent(accesses, machineId), null, {}).naoPode.find((i) => i.grupo === 'computador')?.motivo
    expect(reason({ computador: 'write' }, null)).toBe('sem-maquina')
    expect(reason({ computador: 'none' }, null)).toBe('desligado-no-agente')
    expect(reason({ computador: 'write' }, 'm1')).toBeUndefined()
  })

  test('management: only the main one has it without ticking', () => {
    expect(engineAccess(agent(), 'gestao', 'ag1')).toBe('write')
    expect(engineAccess(agent(), 'gestao', 'outro')).toBe('none')
  })

  test('reduction lowers access and gives the reason', () => {
    const a = agent({ arquivos: 'write', web: 'read' })
    const e = engineScope(a, null, { arquivos: 'read', web: 'none' })
    expect(e.pode).toEqual([
      expect.objectContaining({ grupo: 'arquivos', acesso: 'read', doAgente: 'write' }),
    ])
    expect(e.naoPode.find((i) => i.grupo === 'web')?.motivo).toBe('tirado-na-conversa')
    const used = applyReductions(a, null, { arquivos: 'read', web: 'none' })
    expect(used.acessos.arquivos).toBe('read')
    expect(used.acessos.web).toBe('none')
  })

  test('trying to widen through the reduction changes nothing', () => {
    const a = agent({ web: 'read' })
    expect(applyReductions(a, null, { web: 'write', comandos: 'write' }).acessos).toMatchObject({
      web: 'read',
      comandos: 'none',
    })
  })

  test('an invalid reduction means none; an unknown group is ignored', () => {
    const a = agent({ web: 'write' })
    const used = applyReductions(a, null, { web: 'tudo', inventado: 'write', __proto__: 'write' })
    expect(used.acessos.web).toBe('none')
    expect(used.acessos.inventado).toBeUndefined()
    expect(applyReductions(a, null, 'lixo').acessos.web).toBe('write')
  })

  test('read failure: nothing passes, neither connected account nor machine', () => {
    const a = agent({ arquivos: 'write', 'app:c1': 'write' })
    const used = applyReductions(a, 'ag1', null)
    expect(Object.values(used.acessos).every((x) => x === 'none')).toBe(true)
    expect(used.maquinaId).toBeNull()
    expect(available(used.acessos)).toEqual([])
    const e = engineScope(a, 'ag1', null)
    expect(e.restrito).toBe(true)
    expect(e.pode).toEqual([])
  })

  test('property: with any reduction, the run never gains access', () => {
    let seed = 7
    const draw = <T>(xs: T[]): T => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31
      return xs[seed % xs.length] as T
    }
    const groups = [...TOOL_GROUPS.map((g) => g.id), 'app:c1', 'inventado']
    for (let i = 0; i < 300; i++) {
      const accesses: Record<string, Access> = {}
      for (const g of groups) if (draw([true, false])) accesses[g] = draw(ACCESSES)
      const a = agent(accesses, draw(['m1', null]))
      const main = draw(['ag1', null])
      const reductions: Record<string, unknown> = {}
      for (const g of groups) if (draw([true, false])) reductions[g] = draw([...ACCESSES, 'x'])
      const used = applyReductions(a, main, reductions)
      for (const g of groups) {
        const before =
          g.startsWith('app:') || g === 'inventado' ? (accesses[g] ?? 'none') : engineAccess(a, g, main)
        expect(ORDER[used.acessos[g] ?? 'none']).toBeLessThanOrEqual(ORDER[before])
      }
      expect(used.maquinaId).toBe(a.maquinaId)
      // a tela e a execução dizem a mesma coisa sobre cada grupo
      const e = engineScope(a, main, reductions)
      for (const item of [...e.pode, ...e.naoPode])
        expect(item.acesso).toBe(used.acessos[item.grupo] ?? 'none')
    }
  })
})
