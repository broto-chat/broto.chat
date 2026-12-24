import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { Computer } from './computer'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

const root = () => {
  const p = temporaryFolder('broto-computador-')
  folders.push(p)
  return p
}

describe("a person's computer", () => {
  test('one agent at a time, and each action is reported to the app before it starts', async () => {
    const usages: { agente: string; acao: string; em: number }[] = []
    const c = new Computer(root(), (agent, action) =>
      usages.push({ agente: agent, acao: action, em: Date.now() }),
    )
    const start = Date.now()
    await Promise.all([c.fechaNavegador('ana'), c.fechaNavegador('bia')])
    expect(usages.map((u) => [u.agente, u.acao])).toEqual([
      ['ana', 'fechou o navegador'],
      ['bia', 'fechou o navegador'],
    ])
    expect((usages[1]?.em ?? 0) - start).toBeGreaterThanOrEqual(450)
  })

  test('the agent folder stays inside the root, even with a name that tries to escape it', () => {
    const r = root()
    const c = new Computer(r)
    expect(c.pasta('../../etc')).toBe(join(r, 'agentes', 'etc'))
    expect(c.pasta('a/b\\c')).toBe(join(r, 'agentes', 'abc'))
  })

  test('no live screen or thumbnail: the screen only appears through a requested photo', async () => {
    const c = new Computer(root())
    await expect(c.abreVnc('ana')).rejects.toThrow('no live screen')
    expect(await c.miniatura('ana', 480)).toBeNull()
  })

  test("commands inherit the person's screen: no display per agent", () => {
    expect(new Computer(root()).display('ana')).toBeNull()
  })
})
