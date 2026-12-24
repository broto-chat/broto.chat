import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import {
  downloadedFolder,
  downloadedList,
  MAX_DOWNLOADED,
  prepareDownloads,
  readDownloaded,
} from '../src/downloaded'

const root = temporaryFolder('broto-baixados-')
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('agent browser downloads (ADR 0060)', () => {
  const folder = join(root, 'agente')
  const dir = downloadedFolder(folder)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'relatorio.xlsx'), 'planilha')
  writeFileSync(join(dir, 'antigo.csv'), 'a,b')
  writeFileSync(join(dir, 'pela-metade.xlsx.crdownload'), 'x')
  writeFileSync(join(dir, '.escondido'), 'x')
  mkdirSync(join(dir, 'uma-pasta'))
  utimesSync(join(dir, 'antigo.csv'), new Date(2026, 0, 1), new Date(2026, 0, 1))
  writeFileSync(join(folder, 'segredo.txt'), 'fora dos downloads')

  test('lists only finished files, newest to oldest', () => {
    expect(downloadedList(folder).map((a) => a.nome)).toEqual(['relatorio.xlsx', 'antigo.csv'])
  })

  test('without a downloads folder, empty list', () => {
    expect(downloadedList(join(root, 'outro'))).toEqual([])
  })

  test('reads a file by name, in base64', () => {
    const b = readDownloaded(folder, 'relatorio.xlsx')
    expect(Buffer.from(b.base64, 'base64').toString()).toBe('planilha')
    expect(b.tamanho).toBe(8)
  })

  test('nothing outside the folder, hidden, partial, a folder or too large', () => {
    expect(() => readDownloaded(folder, '../segredo.txt')).toThrow('invalid file name')
    expect(() => readDownloaded(folder, '/etc/passwd')).toThrow('invalid file name')
    expect(() => readDownloaded(folder, '.escondido')).toThrow('invalid file name')
    expect(() => readDownloaded(folder, 'pela-metade.xlsx.crdownload')).toThrow('has not finished yet')
    expect(() => readDownloaded(folder, 'uma-pasta')).toThrow('not a file')
    expect(() => readDownloaded(folder, 'nao-existe.pdf')).toThrow('could not find')
    writeFileSync(join(dir, 'enorme.zip'), Buffer.alloc(MAX_DOWNLOADED + 1))
    expect(() => readDownloaded(folder, 'enorme.zip')).toThrow('the limit to deliver is 10 MB')
  })

  test('Chrome downloads straight into the folder without asking, and the other preferences stay', () => {
    const profile = join(root, 'perfil')
    mkdirSync(join(profile, 'Default'), { recursive: true })
    writeFileSync(join(profile, 'Default', 'Preferences'), JSON.stringify({ outra: 1, download: { x: 2 } }))
    prepareDownloads(profile, folder)
    const p = JSON.parse(readFileSync(join(profile, 'Default', 'Preferences'), 'utf8'))
    expect(p.outra).toBe(1)
    expect(p.download).toMatchObject({ x: 2, default_directory: dir, prompt_for_download: false })
  })
})
