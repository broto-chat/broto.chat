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

describe('computador de uma pessoa', () => {
  test('um agente de cada vez, e cada ação é contada ao app antes de começar', async () => {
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

  test('a pasta do agente fica dentro da raiz, mesmo com nome que tenta sair dela', () => {
    const r = raiz()
    const c = new Computador(r)
    expect(c.pasta('../../etc')).toBe(join(r, 'agentes', 'etc'))
    expect(c.pasta('a/b\\c')).toBe(join(r, 'agentes', 'abc'))
  })

  test('sem tela ao vivo nem miniatura: a tela só aparece por foto pedida', async () => {
    const c = new Computador(raiz())
    await expect(c.abreVnc('ana')).rejects.toThrow('não há tela ao vivo')
    expect(await c.miniatura('ana', 480)).toBeNull()
  })

  test('os comandos herdam a tela da pessoa: nenhum display por agente', () => {
    expect(new Computador(raiz()).display('ana')).toBeNull()
  })
})
