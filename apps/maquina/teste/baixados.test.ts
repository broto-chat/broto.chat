import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { leBaixado, listaBaixados, MAX_BAIXADO, pastaBaixados, preparaDownloads } from '../src/baixados'

const raiz = pastaTemporaria('broto-baixados-')
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

describe('downloads do navegador do agente (ADR 0060)', () => {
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

  test('lista só arquivos terminados, do mais novo ao mais velho', () => {
    expect(listaBaixados(pasta).map((a) => a.nome)).toEqual(['relatorio.xlsx', 'antigo.csv'])
  })

  test('sem pasta de downloads, lista vazia', () => {
    expect(listaBaixados(join(raiz, 'outro'))).toEqual([])
  })

  test('lê um arquivo pelo nome, em base64', () => {
    const b = leBaixado(pasta, 'relatorio.xlsx')
    expect(Buffer.from(b.base64, 'base64').toString()).toBe('planilha')
    expect(b.tamanho).toBe(8)
  })

  test('nada fora da pasta, escondido, pela metade, pasta ou grande demais', () => {
    expect(() => leBaixado(pasta, '../segredo.txt')).toThrow('invalid file name')
    expect(() => leBaixado(pasta, '/etc/passwd')).toThrow('invalid file name')
    expect(() => leBaixado(pasta, '.escondido')).toThrow('invalid file name')
    expect(() => leBaixado(pasta, 'pela-metade.xlsx.crdownload')).toThrow('has not finished yet')
    expect(() => leBaixado(pasta, 'uma-pasta')).toThrow('not a file')
    expect(() => leBaixado(pasta, 'nao-existe.pdf')).toThrow('could not find')
    writeFileSync(join(dir, 'enorme.zip'), Buffer.alloc(MAX_BAIXADO + 1))
    expect(() => leBaixado(pasta, 'enorme.zip')).toThrow('the limit to deliver is 10 MB')
  })

  test('o Chrome baixa direto na pasta, sem perguntar, e as outras preferências ficam', () => {
    const perfil = join(raiz, 'perfil')
    mkdirSync(join(perfil, 'Default'), { recursive: true })
    writeFileSync(join(perfil, 'Default', 'Preferences'), JSON.stringify({ outra: 1, download: { x: 2 } }))
    preparaDownloads(perfil, pasta)
    const p = JSON.parse(readFileSync(join(perfil, 'Default', 'Preferences'), 'utf8'))
    expect(p.outra).toBe(1)
    expect(p.download).toMatchObject({ x: 2, default_directory: dir, prompt_for_download: false })
  })
})
