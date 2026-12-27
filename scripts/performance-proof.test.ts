import { expect, test } from 'bun:test'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateMap } from '../packages/types/src/contract'
import { temporaryFolder } from '../packages/types/src/temporary'
import { bundleProof, measureBundle, readPerformanceRatchet, resumeRounds } from './performance-proof'
import { readContract } from './verify'

const ROOT = join(import.meta.dir, '..')
const contract = readContract(ROOT)

test('the broto.chat performance ratchet is valid and points to what exists in the map', () => {
  const { catraca } = readPerformanceRatchet(ROOT, contract)
  expect(contract.performance).toBe('broto.performance.json')
  expect(catraca.rounds).toBeGreaterThanOrEqual(3)
  for (const m of Object.values(catraca.measures)) expect(m.slack).toBeLessThanOrEqual(0.5)
})

test('every function in every PR proof has piloting in the map', () => {
  const v = validateMap(JSON.parse(readFileSync(join(ROOT, contract.map ?? ''), 'utf8')))
  const map = v.ok ? v.mapa : { funcoes: [] }
  for (const id of contract.proofs?.functions ?? [])
    expect({ id, pilotagem: !!map.funcoes.find((f) => f.id === id)?.pilotagem }).toEqual({
      id,
      pilotagem: true,
    })
})

test('the bundle sums js and css, with and without gzip', () => {
  const folder = temporaryFolder('broto-bundle-')
  try {
    mkdirSync(join(folder, 'sub'))
    writeFileSync(join(folder, 'a.js'), 'x'.repeat(1000))
    writeFileSync(join(folder, 'sub', 'b.css'), 'y'.repeat(500))
    writeFileSync(join(folder, 'c.png'), 'z'.repeat(9999))
    const b = measureBundle(folder)
    expect(b.bytes).toBe(1500)
    expect(b.arquivos.map((a) => a.arquivo)).toEqual(['a.js', 'sub/b.css'])
    expect(b.gzip).toBeLessThan(200)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('the round summary is the median, with the minimum, the maximum and the spread', () => {
  const r = resumeRounds([
    { aberturaMs: 900.123, digitacaoMs: 14, digitacaoP90Ms: 20, memoriaJsBytes: 10 },
    { aberturaMs: 1000, digitacaoMs: 15, digitacaoP90Ms: 22, memoriaJsBytes: 12 },
    { aberturaMs: 1100, digitacaoMs: 13, digitacaoP90Ms: 21, memoriaJsBytes: 11 },
  ])
  expect(r['opening-ms']).toEqual({ mediana: 1000, min: 900.12, max: 1100, espalhamento: 0.2 })
  expect(r['typing-ms'].mediana).toBe(14)
  expect(r['js-memory-bytes']).toEqual({ mediana: 11, min: 10, max: 12, espalhamento: 0.182 })
})

test('the bundle proof builds, compares with the margin and lowers the reference', () => {
  const root = temporaryFolder('broto-prova-bundle-')
  try {
    const ratchet = structuredClone(readPerformanceRatchet(ROOT, contract).catraca)
    ratchet.bundle = { build: "mkdir -p montado && printf '%01000d' 0 > montado/a.js", folder: 'montado' }
    const record = (bytes: number) => {
      ratchet.measures['bundle-bytes'] = { reference: bytes, slack: 0.02 }
      writeFileSync(join(root, 'desempenho.json'), JSON.stringify(ratchet))
    }
    const proof = (descer = false) =>
      bundleProof({
        raiz: root,
        contrato: { version: 1, gates: [], rules: [], performance: 'desempenho.json' },
        descer,
      })
    record(990)
    expect(proof()).toBe(0)
    record(970)
    expect(proof()).toBe(1)
    record(5000)
    expect(proof(true)).toBe(0)
    const fresh = JSON.parse(readFileSync(join(root, 'desempenho.json'), 'utf8'))
    expect(fresh.measures['bundle-bytes'].reference).toBe(1000)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
