import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { Computador } from './computador'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

const raiz = () => {
  const p = pastaTemporaria('broto-computador-')
  pastas.push(p)
  return p
}

describe("a person's computer", () => {
  test('one agent at a time, and each action is reported to the app before it starts', async () => {
    const usos: { agente: string; acao: string; em: number }[] = []
    const c = new Computador(raiz(), (agente, acao) => usos.push({ agente, acao, em: Date.now() }))
    const inicio = Date.now()
    await Promise.all([c.fechaNavegador('ana'), c.fechaNavegador('bia')])
    expect(usos.map((u) => [u.agente, u.acao])).toEqual([
      ['ana', 'fechou o navegador'],
      ['bia', 'fechou o navegador'],
    ])
    expect((usos[1]?.em ?? 0) - inicio).toBeGreaterThanOrEqual(450)
  })

  test('the agent folder stays inside the root, even with a name that tries to escape it', () => {
    const r = raiz()
    const c = new Computador(r)
    expect(c.pasta('../../etc')).toBe(join(r, 'agentes', 'etc'))
    expect(c.pasta('a/b\\c')).toBe(join(r, 'agentes', 'abc'))
  })

  test('no live screen or thumbnail: the screen only appears through a requested photo', async () => {
    const c = new Computador(raiz())
    await expect(c.abreVnc('ana')).rejects.toThrow('no live screen')
    expect(await c.miniatura('ana', 480)).toBeNull()
  })

  test("commands inherit the person's screen: no display per agent", () => {
    expect(new Computador(raiz()).display('ana')).toBeNull()
  })
})
