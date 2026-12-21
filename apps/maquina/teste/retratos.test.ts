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
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { spawnSync } from 'bun'
import { Retratos } from '../src/retratos'

let raiz = ''
let pasta = ''
beforeEach(() => {
  raiz = pastaTemporaria('retratos-')
  pasta = join(raiz, 'agentes', 'ana')
  mkdirSync(pasta, { recursive: true })
})
afterEach(() => rmSync(raiz, { recursive: true, force: true }))

const ler = (f: string) => readFileSync(join(pasta, f), 'utf8')

describe('retratos da pasta do agente', () => {
  test('cria, altera e apaga por comando de shell e volta ao retrato', () => {
    writeFileSync(join(pasta, 'a.txt'), 'um')
    writeFileSync(join(pasta, 'b.txt'), 'dois')
    const r = new Retratos(raiz)
    const t = r.tirar('ana', pasta)
    if (!t.ok) throw new Error(t.motivo)
    spawnSync(['sh', '-c', 'echo novo > c.txt; echo mudou > a.txt; rm b.txt'], { cwd: pasta })
    expect(r.mudancas('ana', pasta, t.id)).toEqual({
      criados: ['c.txt'],
      alterados: ['a.txt'],
      apagados: ['b.txt'],
    })
    const v = r.volta('ana', pasta, t.id, false)
    expect(v.ok).toBe(true)
    expect(ler('a.txt')).toBe('um')
    expect(ler('b.txt')).toBe('dois')
    expect(existsSync(join(pasta, 'c.txt'))).toBe(false)
  })

  test('voltar tira antes um retrato e dá para voltar o voltar', () => {
    writeFileSync(join(pasta, 'a.txt'), 'um')
    const r = new Retratos(raiz)
    const t = r.tirar('ana', pasta)
    if (!t.ok) throw new Error(t.motivo)
    writeFileSync(join(pasta, 'a.txt'), 'dois')
    const v = r.volta('ana', pasta, t.id, false)
    if (!v.ok || !v.antes) throw new Error('sem retrato do estado atual')
    expect(ler('a.txt')).toBe('um')
    r.volta('ana', pasta, v.antes, false)
    expect(ler('a.txt')).toBe('dois')
  })

  test('.navegador, node_modules e arquivos grandes ficam de fora', () => {
    mkdirSync(join(pasta, '.navegador'))
    mkdirSync(join(pasta, 'node_modules'))
    writeFileSync(join(pasta, '.navegador', 'x'), 'perfil')
    writeFileSync(join(pasta, 'node_modules', 'y'), 'lib')
    writeFileSync(join(pasta, 'grande.bin'), 'x'.repeat(50))
    writeFileSync(join(pasta, 'a.txt'), 'um')
    const r = new Retratos(raiz, { retratosPorAgente: 20, maxBytesPorArquivo: 10, maxBytesDaPasta: 1000 })
    const t = r.tirar('ana', pasta)
    if (!t.ok) throw new Error(t.motivo)
    expect(t.foraGrandes).toEqual(['grande.bin'])
    rmSync(join(pasta, '.navegador'), { recursive: true })
    rmSync(join(pasta, 'grande.bin'))
    writeFileSync(join(pasta, 'a.txt'), 'mudou')
    r.volta('ana', pasta, t.id, false)
    expect(ler('a.txt')).toBe('um')
    expect(existsSync(join(pasta, '.navegador'))).toBe(false)
    expect(existsSync(join(pasta, 'grande.bin'))).toBe(false)
  })

  test('passar do teto da pasta segue sem retrato e diz por quê', () => {
    writeFileSync(join(pasta, 'a.txt'), 'x'.repeat(100))
    const t = new Retratos(raiz, {
      retratosPorAgente: 20,
      maxBytesPorArquivo: 1000,
      maxBytesDaPasta: 10,
    }).tirar('ana', pasta)
    expect(t.ok).toBe(false)
    if (!t.ok) expect(t.motivo).toContain('limit')
  })

  test('repositório dentro da pasta não conta no teto: o retrato sai e o resto volta', () => {
    const repo = join(pasta, 'trabalhos', 'ramo')
    mkdirSync(repo, { recursive: true })
    spawnSync(['git', 'init', '-q'], { cwd: repo })
    writeFileSync(join(repo, 'grande.txt'), 'x'.repeat(500))
    writeFileSync(join(pasta, 'nota.txt'), 'antes')
    const r = new Retratos(raiz, { retratosPorAgente: 20, maxBytesPorArquivo: 1000, maxBytesDaPasta: 100 })
    const t = r.tirar('ana', pasta)
    if (!t.ok) throw new Error(t.motivo)
    writeFileSync(join(pasta, 'nota.txt'), 'depois')
    expect(r.volta('ana', pasta, t.id, false).ok).toBe(true)
    expect(ler('nota.txt')).toBe('antes')
    expect(readFileSync(join(repo, 'grande.txt'), 'utf8')).toHaveLength(500)
  })

  test('guarda só os últimos N retratos', async () => {
    const r = new Retratos(raiz, { retratosPorAgente: 2, maxBytesPorArquivo: 1e6, maxBytesDaPasta: 1e6 })
    const ids: string[] = []
    for (let i = 0; i < 4; i++) {
      writeFileSync(join(pasta, 'a.txt'), String(i))
      const t = r.tirar('ana', pasta)
      if (!t.ok) throw new Error(t.motivo)
      ids.push(t.id)
      await Bun.sleep(3)
    }
    expect(
      r
        .lista('ana', pasta)
        .map((x) => x.id)
        .sort(),
    ).toEqual(ids.slice(2).sort())
  })

  test('não restaura com execução rodando nem com id inventado', () => {
    const r = new Retratos(raiz)
    const t = r.tirar('ana', pasta)
    if (!t.ok) throw new Error(t.motivo)
    expect(r.volta('ana', pasta, t.id, true).ok).toBe(false)
    expect(r.volta('ana', pasta, '../../etc', false).ok).toBe(false)
    expect(r.volta('ana', pasta, '0000000000000-abcdef', false).ok).toBe(false)
  })

  test('restaurar nunca escreve fora da pasta, nem por link simbólico', () => {
    const fora = join(raiz, 'fora')
    mkdirSync(fora)
    mkdirSync(join(pasta, 'sub'))
    writeFileSync(join(pasta, 'sub', 'f.txt'), 'dentro')
    const r = new Retratos(raiz)
    const t = r.tirar('ana', pasta)
    if (!t.ok) throw new Error(t.motivo)
    // o agente troca a pasta por um link para fora
    rmSync(join(pasta, 'sub'), { recursive: true })
    symlinkSync(fora, join(pasta, 'sub'))
    const v = r.volta('ana', pasta, t.id, false)
    expect(existsSync(join(fora, 'f.txt'))).toBe(false)
    expect(v.ok).toBe(true)
    // o link some e a pasta de verdade volta, tudo dentro da pasta do agente
    expect(lstatSync(join(pasta, 'sub')).isSymbolicLink()).toBe(false)
    expect(ler('sub/f.txt')).toBe('dentro')
    expect(existsSync(fora)).toBe(true)
  })

  test('a pasta de retratos fica fora da pasta do agente e só o dono entra', () => {
    writeFileSync(join(pasta, 'a.txt'), 'um')
    const r = new Retratos(raiz)
    r.tirar('ana', pasta)
    expect(existsSync(join(pasta, '.git'))).toBe(false)
    if (process.platform !== 'win32') {
      expect(statSync(join(raiz, 'retratos')).mode & 0o077).toBe(0)
      expect(statSync(join(raiz, 'retratos', 'ana.git')).mode & 0o077).toBe(0)
    }
  })

  test('apagar os retratos do agente some com tudo', () => {
    writeFileSync(join(pasta, '.env'), 'SEGREDO=1')
    const r = new Retratos(raiz)
    r.tirar('ana', pasta)
    r.apaga('ana')
    expect(r.lista('ana', pasta)).toEqual([])
    expect(existsSync(join(raiz, 'retratos', 'ana.git'))).toBe(false)
  })

  test('link pendurado no lugar do arquivo não escreve fora da pasta', () => {
    const fora = join(raiz, 'fora')
    mkdirSync(fora)
    writeFileSync(join(pasta, 'x'), 'bom')
    const r = new Retratos(raiz)
    const t = r.tirar('ana', pasta)
    if (!t.ok) throw new Error(t.motivo)
    rmSync(join(pasta, 'x'))
    symlinkSync(join(fora, 'novo'), join(pasta, 'x'))
    const v = r.volta('ana', pasta, t.id, false)
    expect(v.ok).toBe(true)
    expect(existsSync(join(fora, 'novo'))).toBe(false)
    expect(lstatSync(join(pasta, 'x')).isSymbolicLink()).toBe(false)
    expect(ler('x')).toBe('bom')
  })

  test('hardlink para arquivo de fora não sobrescreve o de fora', () => {
    const fora = join(raiz, 'segredo.txt')
    writeFileSync(fora, 'segredo-de-fora')
    writeFileSync(join(pasta, 'x'), 'bom')
    const r = new Retratos(raiz)
    const t = r.tirar('ana', pasta)
    if (!t.ok) throw new Error(t.motivo)
    rmSync(join(pasta, 'x'))
    linkSync(fora, join(pasta, 'x'))
    const v = r.volta('ana', pasta, t.id, false)
    expect(v.ok).toBe(true)
    expect(readFileSync(fora, 'utf8')).toBe('segredo-de-fora')
    expect(ler('x')).toBe('bom')
  })

  test('link simbólico guardado no retrato não volta e é recusado', () => {
    const fora = join(raiz, 'fora')
    mkdirSync(fora)
    writeFileSync(join(fora, 'alvo'), 'de-fora')
    symlinkSync(join(fora, 'alvo'), join(pasta, 'atalho'))
    writeFileSync(join(pasta, 'a.txt'), 'um')
    const r = new Retratos(raiz)
    const t = r.tirar('ana', pasta)
    if (!t.ok) throw new Error(t.motivo)
    rmSync(join(pasta, 'atalho'))
    writeFileSync(join(pasta, 'a.txt'), 'dois')
    const v = r.volta('ana', pasta, t.id, false)
    if (!v.ok) throw new Error(v.erro)
    expect(v.recusados).toContain('atalho')
    expect(existsSync(join(pasta, 'atalho'))).toBe(false)
    expect(readFileSync(join(fora, 'alvo'), 'utf8')).toBe('de-fora')
    expect(ler('a.txt')).toBe('um')
  })

  test('arquivo que virou pasta volta a ser arquivo e o resto continua', () => {
    writeFileSync(join(pasta, 'x'), 'bom')
    writeFileSync(join(pasta, 'z'), 'z1')
    const r = new Retratos(raiz)
    const t = r.tirar('ana', pasta)
    if (!t.ok) throw new Error(t.motivo)
    rmSync(join(pasta, 'x'))
    mkdirSync(join(pasta, 'x'))
    writeFileSync(join(pasta, 'x', 'y'), 'novo')
    writeFileSync(join(pasta, 'z'), 'z2')
    const v = r.volta('ana', pasta, t.id, false)
    expect(v.ok).toBe(true)
    expect(ler('x')).toBe('bom')
    expect(ler('z')).toBe('z1')
  })
})
