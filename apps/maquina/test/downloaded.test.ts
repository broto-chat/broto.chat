import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { leBaixado, listaBaixados, MAX_BAIXADO, pastaBaixados, preparaDownloads } from '../src/downloaded'

const raiz = temporaryFolder('broto-baixados-')
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

describe('agent browser downloads (ADR 0060)', () => {
  const pasta = join(raiz, 'agente')
  const dir = pastaBaixados(pasta)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'relatorio.xlsx'), 'planilha')
  writeFileSync(join(dir, 'antigo.csv'), 'a,b')
  writeFileSync(join(dir, 'pela-metade.xlsx.crdownload'), 'x')
  writeFileSync(join(dir, '.escondido'), 'x')
  mkdirSync(join(dir, 'uma-pasta'))
  utimesSync(join(dir, 'antigo.csv'), new Date(2026, 0, 1), new Date(2026, 0, 1))
  writeFileSync(join(pasta, 'segredo.txt'), 'fora dos downloads')

  test('lists only finished files, newest to oldest', () => {
    expect(listaBaixados(pasta).map((a) => a.nome)).toEqual(['relatorio.xlsx', 'antigo.csv'])
  })

  test('without a downloads folder, empty list', () => {
    expect(listaBaixados(join(raiz, 'outro'))).toEqual([])
  })

  test('reads a file by name, in base64', () => {
    const b = leBaixado(pasta, 'relatorio.xlsx')
    expect(Buffer.from(b.base64, 'base64').toString()).toBe('planilha')
    expect(b.tamanho).toBe(8)
  })

  test('nothing outside the folder, hidden, partial, a folder or too large', () => {
    expect(() => leBaixado(pasta, '../segredo.txt')).toThrow('invalid file name')
    expect(() => leBaixado(pasta, '/etc/passwd')).toThrow('invalid file name')
    expect(() => leBaixado(pasta, '.escondido')).toThrow('invalid file name')
    expect(() => leBaixado(pasta, 'pela-metade.xlsx.crdownload')).toThrow('has not finished yet')
    expect(() => leBaixado(pasta, 'uma-pasta')).toThrow('not a file')
    expect(() => leBaixado(pasta, 'nao-existe.pdf')).toThrow('could not find')
    writeFileSync(join(dir, 'enorme.zip'), Buffer.alloc(MAX_BAIXADO + 1))
    expect(() => leBaixado(pasta, 'enorme.zip')).toThrow('the limit to deliver is 10 MB')
  })

  test('Chrome downloads straight into the folder without asking, and the other preferences stay', () => {
    const perfil = join(raiz, 'perfil')
    mkdirSync(join(perfil, 'Default'), { recursive: true })
    writeFileSync(join(perfil, 'Default', 'Preferences'), JSON.stringify({ outra: 1, download: { x: 2 } }))
    preparaDownloads(perfil, pasta)
    const p = JSON.parse(readFileSync(join(perfil, 'Default', 'Preferences'), 'utf8'))
    expect(p.outra).toBe(1)
    expect(p.download).toMatchObject({ x: 2, default_directory: dir, prompt_for_download: false })
  })
})
