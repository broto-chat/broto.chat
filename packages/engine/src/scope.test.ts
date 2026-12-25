import { describe, expect, test } from 'bun:test'
import { type Access, TOOL_GROUPS } from '@broto/types'
import { applyReductions, engineAccess, engineScope } from './scope'
import { available } from './tools'

const ORDER: Record<Access, number> = { nenhum: 0, ler: 1, escrever: 2 }
const ACCESSES: Access[] = ['nenhum', 'ler', 'escrever']

const agent = (accesses: Record<string, Access> = {}, machineId: string | null = 'm1') => ({
  id: 'ag1',
  acessos: accesses,
  maquinaId: machineId,
})

describe('conversation scope in the engine', () => {
  test('a group with no ticked value cannot, even with a default in the type', () => {
    // web tem padrão "ler" em TOOL_GROUPS, mas o motor só dá o que está marcado
    const e = engineScope(agent({ arquivos: 'escrever' }), null, {})
    expect(e.pode.map((i) => i.grupo)).toEqual(['arquivos'])
    expect(e.naoPode.find((i) => i.grupo === 'web')?.motivo).toBe('desligado-no-agente')
  })

  test('without a machine there is no screen or browser', () => {
    const e = engineScope(agent({ computador: 'escrever' }, null), null, {})
    expect(e.pode.map((i) => i.grupo)).not.toContain('computador')
    expect(applyReductions(agent({ computador: 'escrever' }, null), null, {}).acessos.computador).toBe(
      'nenhum',
    )
  })

  test('without a machine the scope says why', () => {
    const reason = (accesses: Record<string, Access>, machineId: string | null) =>
      engineScope(agent(accesses, machineId), null, {}).naoPode.find((i) => i.grupo === 'computador')?.motivo
    expect(reason({ computador: 'escrever' }, null)).toBe('sem-maquina')
    expect(reason({ computador: 'nenhum' }, null)).toBe('desligado-no-agente')
    expect(reason({ computador: 'escrever' }, 'm1')).toBeUndefined()
  })

  test('management: only the main one has it without ticking', () => {
    expect(engineAccess(agent(), 'gestao', 'ag1')).toBe('escrever')
    expect(engineAccess(agent(), 'gestao', 'outro')).toBe('nenhum')
  })

  test('reduction lowers access and gives the reason', () => {
    const a = agent({ arquivos: 'escrever', web: 'ler' })
    const e = engineScope(a, null, { arquivos: 'ler', web: 'nenhum' })
    expect(e.pode).toEqual([
      expect.objectContaining({ grupo: 'arquivos', acesso: 'ler', doAgente: 'escrever' }),
    ])
    expect(e.naoPode.find((i) => i.grupo === 'web')?.motivo).toBe('tirado-na-conversa')
    const used = applyReductions(a, null, { arquivos: 'ler', web: 'nenhum' })
    expect(used.acessos.arquivos).toBe('ler')
    expect(used.acessos.web).toBe('nenhum')
  })

  test('trying to widen through the reduction changes nothing', () => {
    const a = agent({ web: 'ler' })
    expect(applyReductions(a, null, { web: 'escrever', comandos: 'escrever' }).acessos).toMatchObject({
      web: 'ler',
      comandos: 'nenhum',
    })
  })

  test('an invalid reduction means none; an unknown group is ignored', () => {
    const a = agent({ web: 'escrever' })
    const used = applyReductions(a, null, { web: 'tudo', inventado: 'escrever', __proto__: 'escrever' })
    expect(used.acessos.web).toBe('nenhum')
    expect(used.acessos.inventado).toBeUndefined()
    expect(applyReductions(a, null, 'lixo').acessos.web).toBe('escrever')
  })

  test('read failure: nothing passes, neither connected account nor machine', () => {
    const a = agent({ arquivos: 'escrever', 'app:c1': 'escrever' })
    const used = applyReductions(a, 'ag1', null)
    expect(Object.values(used.acessos).every((x) => x === 'nenhum')).toBe(true)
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
          g.startsWith('app:') || g === 'inventado' ? (accesses[g] ?? 'nenhum') : engineAccess(a, g, main)
        expect(ORDER[used.acessos[g] ?? 'nenhum']).toBeLessThanOrEqual(ORDER[before])
      }
      expect(used.maquinaId).toBe(a.maquinaId)
      // a tela e a execução dizem a mesma coisa sobre cada grupo
      const e = engineScope(a, main, reductions)
      for (const item of [...e.pode, ...e.naoPode])
        expect(item.acesso).toBe(used.acessos[item.grupo] ?? 'nenhum')
    }
  })
})
