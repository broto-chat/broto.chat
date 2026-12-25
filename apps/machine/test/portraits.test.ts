import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { spawnSync } from 'bun'
import { Portraits } from '../src/portraits'

let root = ''
let folder = ''
beforeEach(() => {
  root = temporaryFolder('retratos-')
  folder = join(root, 'agentes', 'ana')
  mkdirSync(folder, { recursive: true })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const read = (f: string) => readFileSync(join(folder, f), 'utf8')

describe('snapshots of the agent folder', () => {
  test('creates, changes and deletes through a shell command and restores the snapshot', () => {
    writeFileSync(join(folder, 'a.txt'), 'um')
    writeFileSync(join(folder, 'b.txt'), 'dois')
    const r = new Portraits(root)
    const t = r.take('ana', folder)
    if (!t.ok) throw new Error(t.motivo)
    spawnSync(['sh', '-c', 'echo novo > c.txt; echo mudou > a.txt; rm b.txt'], { cwd: folder })
    expect(r.changes('ana', folder, t.id)).toEqual({
      criados: ['c.txt'],
      alterados: ['a.txt'],
      apagados: ['b.txt'],
    })
    const v = r.rollback('ana', folder, t.id, false)
    expect(v.ok).toBe(true)
    expect(read('a.txt')).toBe('um')
    expect(read('b.txt')).toBe('dois')
    expect(existsSync(join(folder, 'c.txt'))).toBe(false)
  })

  test('restoring takes a snapshot first so the restore can be undone', () => {
    writeFileSync(join(folder, 'a.txt'), 'um')
    const r = new Portraits(root)
    const t = r.take('ana', folder)
    if (!t.ok) throw new Error(t.motivo)
    writeFileSync(join(folder, 'a.txt'), 'dois')
    const v = r.rollback('ana', folder, t.id, false)
    if (!v.ok || !v.antes) throw new Error('sem retrato do estado atual')
    expect(read('a.txt')).toBe('um')
    r.rollback('ana', folder, v.antes, false)
    expect(read('a.txt')).toBe('dois')
  })

  test('.navegador, node_modules and large files are left out', () => {
    mkdirSync(join(folder, '.navegador'))
    mkdirSync(join(folder, 'node_modules'))
    writeFileSync(join(folder, '.navegador', 'x'), 'perfil')
    writeFileSync(join(folder, 'node_modules', 'y'), 'lib')
    writeFileSync(join(folder, 'grande.bin'), 'x'.repeat(50))
    writeFileSync(join(folder, 'a.txt'), 'um')
    const r = new Portraits(root, { retratosPorAgente: 20, maxBytesPorArquivo: 10, maxBytesDaPasta: 1000 })
    const t = r.take('ana', folder)
    if (!t.ok) throw new Error(t.motivo)
    expect(t.foraGrandes).toEqual(['grande.bin'])
    rmSync(join(folder, '.navegador'), { recursive: true })
    rmSync(join(folder, 'grande.bin'))
    writeFileSync(join(folder, 'a.txt'), 'mudou')
    r.rollback('ana', folder, t.id, false)
    expect(read('a.txt')).toBe('um')
    expect(existsSync(join(folder, '.navegador'))).toBe(false)
    expect(existsSync(join(folder, 'grande.bin'))).toBe(false)
  })

  test('exceeding the folder cap continues without a snapshot and says why', () => {
    writeFileSync(join(folder, 'a.txt'), 'x'.repeat(100))
    const t = new Portraits(root, {
      retratosPorAgente: 20,
      maxBytesPorArquivo: 1000,
      maxBytesDaPasta: 10,
    }).take('ana', folder)
    expect(t.ok).toBe(false)
    if (!t.ok) expect(t.motivo).toContain('limit')
  })

  test('a repository inside the folder does not count toward the cap: the snapshot is taken and the rest is restored', () => {
    const repo = join(folder, 'trabalhos', 'ramo')
    mkdirSync(repo, { recursive: true })
    spawnSync(['git', 'init', '-q'], { cwd: repo })
    writeFileSync(join(repo, 'grande.txt'), 'x'.repeat(500))
    writeFileSync(join(folder, 'nota.txt'), 'antes')
    const r = new Portraits(root, { retratosPorAgente: 20, maxBytesPorArquivo: 1000, maxBytesDaPasta: 100 })
    const t = r.take('ana', folder)
    if (!t.ok) throw new Error(t.motivo)
    writeFileSync(join(folder, 'nota.txt'), 'depois')
    expect(r.rollback('ana', folder, t.id, false).ok).toBe(true)
    expect(read('nota.txt')).toBe('antes')
    expect(readFileSync(join(repo, 'grande.txt'), 'utf8')).toHaveLength(500)
  })

  test('keeps only the last N snapshots', async () => {
    const r = new Portraits(root, { retratosPorAgente: 2, maxBytesPorArquivo: 1e6, maxBytesDaPasta: 1e6 })
    const ids: string[] = []
    for (let i = 0; i < 4; i++) {
      writeFileSync(join(folder, 'a.txt'), String(i))
      const t = r.take('ana', folder)
      if (!t.ok) throw new Error(t.motivo)
      ids.push(t.id)
      await Bun.sleep(3)
    }
    expect(
      r
        .list('ana', folder)
        .map((x) => x.id)
        .sort(),
    ).toEqual(ids.slice(2).sort())
  })

  test('does not restore while an execution is running or with a made-up id', () => {
    const r = new Portraits(root)
    const t = r.take('ana', folder)
    if (!t.ok) throw new Error(t.motivo)
    expect(r.rollback('ana', folder, t.id, true).ok).toBe(false)
    expect(r.rollback('ana', folder, '../../etc', false).ok).toBe(false)
    expect(r.rollback('ana', folder, '0000000000000-abcdef', false).ok).toBe(false)
  })

  test('restoring never writes outside the folder, not even through a symlink', () => {
    const outside = join(root, 'fora')
    mkdirSync(outside)
    mkdirSync(join(folder, 'sub'))
    writeFileSync(join(folder, 'sub', 'f.txt'), 'dentro')
    const r = new Portraits(root)
    const t = r.take('ana', folder)
    if (!t.ok) throw new Error(t.motivo)
    // o agente troca a pasta por um link para fora
    rmSync(join(folder, 'sub'), { recursive: true })
    symlinkSync(outside, join(folder, 'sub'))
    const v = r.rollback('ana', folder, t.id, false)
    expect(existsSync(join(outside, 'f.txt'))).toBe(false)
    expect(v.ok).toBe(true)
    // o link some e a pasta de verdade volta, tudo dentro da pasta do agente
    expect(lstatSync(join(folder, 'sub')).isSymbolicLink()).toBe(false)
    expect(read('sub/f.txt')).toBe('dentro')
    expect(existsSync(outside)).toBe(true)
  })

  test('the snapshots folder stays outside the agent folder and only the owner can enter', () => {
    writeFileSync(join(folder, 'a.txt'), 'um')
    const r = new Portraits(root)
    r.take('ana', folder)
    expect(existsSync(join(folder, '.git'))).toBe(false)
    if (process.platform !== 'win32') {
      expect(statSync(join(root, 'retratos')).mode & 0o077).toBe(0)
      expect(statSync(join(root, 'retratos', 'ana.git')).mode & 0o077).toBe(0)
    }
  })

  test('deleting the agent snapshots removes everything', () => {
    writeFileSync(join(folder, '.env'), 'SEGREDO=1')
    const r = new Portraits(root)
    r.take('ana', folder)
    r.remove('ana')
    expect(r.list('ana', folder)).toEqual([])
    expect(existsSync(join(root, 'retratos', 'ana.git'))).toBe(false)
  })

  test('a dangling link in place of the file does not write outside the folder', () => {
    const outside = join(root, 'fora')
    mkdirSync(outside)
    writeFileSync(join(folder, 'x'), 'bom')
    const r = new Portraits(root)
    const t = r.take('ana', folder)
    if (!t.ok) throw new Error(t.motivo)
    rmSync(join(folder, 'x'))
    symlinkSync(join(outside, 'novo'), join(folder, 'x'))
    const v = r.rollback('ana', folder, t.id, false)
    expect(v.ok).toBe(true)
    expect(existsSync(join(outside, 'novo'))).toBe(false)
    expect(lstatSync(join(folder, 'x')).isSymbolicLink()).toBe(false)
    expect(read('x')).toBe('bom')
  })

  test('a hardlink to an outside file does not overwrite the outside file', () => {
    const outside = join(root, 'segredo.txt')
    writeFileSync(outside, 'segredo-de-fora')
    writeFileSync(join(folder, 'x'), 'bom')
    const r = new Portraits(root)
    const t = r.take('ana', folder)
    if (!t.ok) throw new Error(t.motivo)
    rmSync(join(folder, 'x'))
    linkSync(outside, join(folder, 'x'))
    const v = r.rollback('ana', folder, t.id, false)
    expect(v.ok).toBe(true)
    expect(readFileSync(outside, 'utf8')).toBe('segredo-de-fora')
    expect(read('x')).toBe('bom')
  })

  test('a symlink stored in the snapshot is not restored and is refused', () => {
    const outside = join(root, 'fora')
    mkdirSync(outside)
    writeFileSync(join(outside, 'alvo'), 'de-fora')
    symlinkSync(join(outside, 'alvo'), join(folder, 'atalho'))
    writeFileSync(join(folder, 'a.txt'), 'um')
    const r = new Portraits(root)
    const t = r.take('ana', folder)
    if (!t.ok) throw new Error(t.motivo)
    rmSync(join(folder, 'atalho'))
    writeFileSync(join(folder, 'a.txt'), 'dois')
    const v = r.rollback('ana', folder, t.id, false)
    if (!v.ok) throw new Error(v.erro)
    expect(v.recusados).toContain('atalho')
    expect(existsSync(join(folder, 'atalho'))).toBe(false)
    expect(readFileSync(join(outside, 'alvo'), 'utf8')).toBe('de-fora')
    expect(read('a.txt')).toBe('um')
  })

  test('a file that became a folder goes back to being a file and the rest carries on', () => {
    writeFileSync(join(folder, 'x'), 'bom')
    writeFileSync(join(folder, 'z'), 'z1')
    const r = new Portraits(root)
    const t = r.take('ana', folder)
    if (!t.ok) throw new Error(t.motivo)
    rmSync(join(folder, 'x'))
    mkdirSync(join(folder, 'x'))
    writeFileSync(join(folder, 'x', 'y'), 'novo')
    writeFileSync(join(folder, 'z'), 'z2')
    const v = r.rollback('ana', folder, t.id, false)
    expect(v.ok).toBe(true)
    expect(read('x')).toBe('bom')
    expect(read('z')).toBe('z1')
  })
})
