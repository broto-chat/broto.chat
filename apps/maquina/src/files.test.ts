/** ADR 0083: arquivos do agente na máquina e a pasta compartilhada. */

import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readlinkSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { enableShared, file, folderInside } from './files'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})
function root() {
  const r = temporaryFolder('broto-arquivos-')
  folders.push(r)
  const a = join(r, 'agentes', 'a1')
  const b = join(r, 'agentes', 'b2')
  mkdirSync(a, { recursive: true })
  mkdirSync(b, { recursive: true })
  return { r, a, b }
}

describe('dentroDaPasta', () => {
  test('refuses to leave the folder', () => {
    expect(folderInside('/x/a', 'sub/arq.txt')).toBe('/x/a/sub/arq.txt')
    expect(() => folderInside('/x/a', '../b/segredo')).toThrow("outside the agent's folder")
    expect(() => folderInside('/x/a', 'compartilhada/../../b')).toThrow("outside the agent's folder")
    expect(() => folderInside('/x/a', '/etc/passwd')).toThrow("outside the agent's folder")
  })
})

describe('shared folder', () => {
  test('two agents see the same folder; a name that already exists stays', async () => {
    const { r, a, b } = root()
    enableShared(r, a)
    enableShared(r, b)
    enableShared(r, a)
    expect(readlinkSync(join(a, 'compartilhada'))).toBe(join(r, 'compartilhada'))
    await file(a, {
      acao: 'escrever',
      caminho: 'compartilhada/repo/LEIAME',
      base64: Buffer.from('oi').toString('base64'),
    })
    const read = await file(b, { acao: 'ler', caminho: 'compartilhada/repo/LEIAME' })
    expect(Buffer.from((read as { base64: string }).base64, 'base64').toString()).toBe('oi')
    const list = (await file(b, { acao: 'listar', caminho: '.' })) as {
      itens: { nome: string; pasta: boolean }[]
    }
    expect(list.itens).toContainEqual({ nome: 'compartilhada', pasta: true })

    const c = join(r, 'agentes', 'c3')
    mkdirSync(join(c, 'compartilhada'), { recursive: true })
    writeFileSync(join(c, 'compartilhada', 'meu'), 'x')
    enableShared(r, c)
    expect(existsSync(join(c, 'compartilhada', 'meu'))).toBe(true)
  })
})

describe('file', () => {
  test('writes, checks and reads; refuses a folder and an outside path', async () => {
    const { a } = root()
    expect(await file(a, { acao: 'existe', caminho: 'x/y.txt' })).toEqual({ existe: false })
    expect(
      await file(a, {
        acao: 'escrever',
        caminho: 'x/y.txt',
        base64: Buffer.from('olá').toString('base64'),
      }),
    ).toEqual({
      tamanho: 4,
    })
    expect(await file(a, { acao: 'existe', caminho: 'x/y.txt' })).toEqual({ existe: true })
    expect(await file(a, { acao: 'ler', caminho: 'x/y.txt' })).toEqual({
      base64: Buffer.from('olá').toString('base64'),
      tamanho: 4,
    })
    await expect(file(a, { acao: 'ler', caminho: 'x' })).rejects.toThrow('not a file')
    await expect(file(a, { acao: 'ler', caminho: '../b2/z' })).rejects.toThrow("outside the agent's folder")
  })
})

describe('machine search', () => {
  test('search and find in the agent folder; unknown order is refused', async () => {
    const { a } = root()
    mkdirSync(join(a, 'app', 'src'), { recursive: true })
    writeFileSync(join(a, 'app', 'src', 'index.ts'), 'export const nome = "broto"\n')
    writeFileSync(join(a, 'app', '.env'), 'NOME=broto\n')
    expect(await file(a, { acao: 'buscar', caminho: 'app', padrao: 'broto' })).toEqual({
      achados: [{ caminho: 'app/src/index.ts', linha: 1, texto: 'export const nome = "broto"' }],
      cortado: false,
      parou: null,
    })
    expect(await file(a, { acao: 'achar', caminho: '.', padrao: '**/*.ts' })).toEqual({
      caminhos: ['app/src/index.ts'],
      cortado: false,
      parou: null,
    })
    await expect(file(a, { acao: 'buscar', caminho: '../b2', padrao: 'x' })).rejects.toThrow(
      "outside the agent's folder",
    )
    await expect(file(a, { acao: 'apagar', caminho: 'x' } as never)).rejects.toThrow('unknown file order')
  })
})
