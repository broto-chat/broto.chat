import { expect, test } from 'bun:test'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateMap } from '../packages/tipos/src/contract'
import { temporaryFolder } from '../packages/tipos/src/temporary'
import { leCatracaDesempenho, medeBundle, provaDoBundle, resumeRodadas } from './prova-desempenho'
import { leContrato } from './verificar'

const RAIZ = join(import.meta.dir, '..')
const contrato = leContrato(RAIZ)

test('the broto.chat performance ratchet is valid and points to what exists in the map', () => {
  const { catraca } = leCatracaDesempenho(RAIZ, contrato)
  expect(contrato.desempenho).toBe('broto.desempenho.json')
  expect(catraca.rodadas).toBeGreaterThanOrEqual(3)
  for (const m of Object.values(catraca.medidas)) expect(m.folga).toBeLessThanOrEqual(0.5)
})

test('every function in every PR proof has piloting in the map', () => {
  const v = validateMap(JSON.parse(readFileSync(join(RAIZ, contrato.mapa ?? ''), 'utf8')))
  const mapa = v.ok ? v.mapa : { funcoes: [] }
  for (const id of contrato.provas?.funcoes ?? [])
    expect({ id, pilotagem: !!mapa.funcoes.find((f) => f.id === id)?.pilotagem }).toEqual({
      id,
      pilotagem: true,
    })
})

test('the bundle sums js and css, with and without gzip', () => {
  const pasta = temporaryFolder('broto-bundle-')
  try {
    mkdirSync(join(pasta, 'sub'))
    writeFileSync(join(pasta, 'a.js'), 'x'.repeat(1000))
    writeFileSync(join(pasta, 'sub', 'b.css'), 'y'.repeat(500))
    writeFileSync(join(pasta, 'c.png'), 'z'.repeat(9999))
    const b = medeBundle(pasta)
    expect(b.bytes).toBe(1500)
    expect(b.arquivos.map((a) => a.arquivo)).toEqual(['a.js', 'sub/b.css'])
    expect(b.gzip).toBeLessThan(200)
  } finally {
    rmSync(pasta, { recursive: true, force: true })
  }
})

test('the round summary is the median, with the minimum, the maximum and the spread', () => {
  const r = resumeRodadas([
    { aberturaMs: 900.123, digitacaoMs: 14, digitacaoP90Ms: 20, memoriaJsBytes: 10 },
    { aberturaMs: 1000, digitacaoMs: 15, digitacaoP90Ms: 22, memoriaJsBytes: 12 },
    { aberturaMs: 1100, digitacaoMs: 13, digitacaoP90Ms: 21, memoriaJsBytes: 11 },
  ])
  expect(r['abertura-ms']).toEqual({ mediana: 1000, min: 900.12, max: 1100, espalhamento: 0.2 })
  expect(r['digitacao-ms'].mediana).toBe(14)
  expect(r['memoria-js-bytes']).toEqual({ mediana: 11, min: 10, max: 12, espalhamento: 0.182 })
})

test('the bundle proof builds, compares with the margin and lowers the reference', () => {
  const raiz = temporaryFolder('broto-prova-bundle-')
  try {
    const catraca = JSON.parse(readFileSync(join(RAIZ, 'broto.desempenho.json'), 'utf8'))
    catraca.bundle = { construir: "mkdir -p montado && printf '%01000d' 0 > montado/a.js", pasta: 'montado' }
    const grava = (bytes: number) => {
      catraca.medidas['bundle-bytes'] = { referencia: bytes, folga: 0.02 }
      writeFileSync(join(raiz, 'desempenho.json'), JSON.stringify(catraca))
    }
    const prova = (descer = false) =>
      provaDoBundle({
        raiz,
        contrato: { versao: 1, portoes: [], regras: [], desempenho: 'desempenho.json' },
        descer,
      })
    grava(990)
    expect(prova()).toBe(0)
    grava(970)
    expect(prova()).toBe(1)
    grava(5000)
    expect(prova(true)).toBe(0)
    const nova = JSON.parse(readFileSync(join(raiz, 'desempenho.json'), 'utf8'))
    expect(nova.medidas['bundle-bytes'].referencia).toBe(1000)
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
})
