import { describe, expect, test } from 'bun:test'
import fc from 'fast-check'
import {
  type ContractFinding,
  type ContractRule,
  compareRatchet,
  countFindings,
  initialRatchet,
  lowerRatchet,
  outputFindings,
  type Ratchet,
  ratchetTotal,
} from './contract'

const OBJECT_NAMES = ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty', 'length', 'name']

const ruleId = fc.oneof(
  fc.stringMatching(/^[a-z0-9]{1,6}(-[a-z0-9]{1,4})?$/),
  fc.constantFrom('constructor', 'length'),
)
const file = fc.oneof(
  { weight: 4, arbitrary: fc.stringMatching(/^[a-z]{1,6}(\/[a-z]{1,6})?\.ts$/) },
  { weight: 1, arbitrary: fc.constantFrom(...OBJECT_NAMES) },
)
const byFile = fc.dictionary(file, fc.integer({ min: 1, max: 40 }), { maxKeys: 5 })
const ratchet = fc.dictionary(ruleId, byFile, { maxKeys: 4 })

const rule = (id: string): ContractRule => ({ id, padrao: 'x', arquivos: ['*.ts'], mensagem: 'm' })

const finding = (rules: string[]) =>
  fc.record({
    regra: fc.constantFrom(...rules),
    arquivo: file,
    linha: fc.nat(),
    trecho: fc.string(),
    ocorrencias: fc.option(fc.integer({ min: 1, max: 9 }), { nil: undefined }),
  })

const rulesAndFindings = fc
  .uniqueArray(ruleId, { minLength: 1, maxLength: 4 })
  .chain((ids) => fc.tuple(fc.constant(ids), fc.array(finding(ids), { maxLength: 30 })))

const value = (c: Ratchet, r: string, a: string) =>
  Object.hasOwn(c, r) && Object.hasOwn(c[r] as object, a) ? (c[r]?.[a] as number) : 0

const inputs = (c: Ratchet) =>
  Object.entries(c).flatMap(([r, pa]) => Object.entries(pa).map(([a, n]) => ({ r, a, n })))

describe('contract ratchet fuzz', () => {
  test('countFindings sums each occurrence once, in the rule and in its file, in any order', () => {
    fc.assert(
      fc.property(rulesAndFindings, ([ids, findings]) => {
        const c = countFindings(ids.map(rule), findings)
        for (const id of ids) expect(Object.hasOwn(c, id)).toBe(true)
        const weight = (x: ContractFinding) => x.ocorrencias ?? 1
        expect(ratchetTotal(c)).toBe(findings.reduce((s, x) => s + weight(x), 0))
        for (const x of findings) {
          const expected = findings
            .filter((y) => y.regra === x.regra && y.arquivo === x.arquivo)
            .reduce((s, y) => s + weight(y), 0)
          expect(value(c, x.regra, x.arquivo)).toBe(expected)
        }
        expect(countFindings(ids.map(rule), [...findings].reverse())).toEqual(c)
      }),
    )
  })

  test('comparing the ratchet with itself finds no change', () => {
    fc.assert(
      fc.property(ratchet, (c) => {
        expect(compareRatchet(c, c)).toEqual({ piorou: [], melhorou: [] })
      }),
    )
  })

  test('what got worse from A to B is what got better from B to A', () => {
    fc.assert(
      fc.property(ratchet, ratchet, (a, b) => {
        const ida = compareRatchet(a, b)
        const rollback = compareRatchet(b, a)
        const swap = rollback.melhorou.map((m) => ({ ...m, antes: m.agora, agora: m.antes }))
        expect(ida.piorou).toEqual(swap)
      }),
    )
  })

  test('each change has the numbers of both ratchets and anything unchanged is left out', () => {
    fc.assert(
      fc.property(ratchet, ratchet, (a, b) => {
        const { piorou, melhorou } = compareRatchet(a, b)
        for (const m of [...piorou, ...melhorou]) {
          expect(m.antes).toBe(value(a, m.regra, m.arquivo))
          expect(m.agora).toBe(value(b, m.regra, m.arquivo))
        }
        const pairs = new Set([...inputs(a), ...inputs(b)].map(({ r, a: f }) => JSON.stringify([r, f])))
        const changed = [...pairs].filter((p) => {
          const [r, f] = JSON.parse(p) as [string, string]
          return value(a, r, f) !== value(b, r, f)
        })
        expect(piorou.length + melhorou.length).toBe(changed.length)
      }),
    )
  })

  test('a new case in any file always shows up as worse', () => {
    fc.assert(
      fc.property(ratchet, ruleId, file, (saved, r, f) => {
        const current: Ratchet = structuredClone(saved)
        const ofRule = Object.hasOwn(current, r) ? (current[r] as Record<string, number>) : {}
        Object.defineProperty(ofRule, f, {
          value: value(saved, r, f) + 1,
          enumerable: true,
          writable: true,
        })
        Object.defineProperty(current, r, { value: ofRule, enumerable: true, writable: true })
        const { piorou } = compareRatchet(saved, current)
        expect(piorou).toContainEqual({
          regra: r,
          arquivo: f,
          antes: value(saved, r, f),
          agora: value(saved, r, f) + 1,
        })
      }),
    )
  })

  test('lowering the ratchet never raises it, stays below both and is idempotent', () => {
    fc.assert(
      fc.property(ratchet, ratchet, (saved, current) => {
        const ids = [...new Set([...Object.keys(saved), ...Object.keys(current)])]
        const rules = ids.map(rule)
        const d = lowerRatchet(saved, current, rules)
        expect(Object.keys(d).sort()).toEqual([...ids].sort())
        for (const { r, a, n } of inputs(d)) {
          expect(n).toBeGreaterThan(0)
          expect(n).toBeLessThanOrEqual(value(saved, r, a))
          expect(n).toBeLessThanOrEqual(value(current, r, a))
        }
        expect(compareRatchet(saved, d).piorou).toEqual([])
        expect(lowerRatchet(d, current, rules)).toEqual(d)
      }),
    )
  })

  test('the initial ratchet keeps the same numbers, comes out equal in any order and returns equal from JSON', () => {
    fc.assert(
      fc.property(ratchet, (c) => {
        const i = initialRatchet(c)
        expect(ratchetTotal(i)).toBe(ratchetTotal(c))
        expect(Object.keys(i).sort()).toEqual(Object.keys(c).sort())
        const onOpposite = Object.fromEntries(
          Object.entries(c)
            .reverse()
            .map(([r, pa]) => [r, Object.fromEntries(Object.entries(pa).reverse())]),
        )
        expect(JSON.stringify(initialRatchet(onOpposite))).toBe(JSON.stringify(i))
        for (const { r, a, n } of inputs(c)) expect(value(i, r, a)).toBe(n)
        expect(compareRatchet(c, JSON.parse(JSON.stringify(i)))).toEqual({ piorou: [], melhorou: [] })
      }),
    )
  })
})

describe('fuzz of reading the rules output', () => {
  const path = fc.stringMatching(/^[a-z0-9_.-]{1,10}(\/[a-z0-9_.-]{1,10}){0,2}$/)

  test('the git grep output comes back as the findings that generated it', () => {
    const line = fc.record({
      arquivo: path,
      linha: fc.integer({ min: 1, max: 99_999 }),
      trecho: fc.string({ unit: 'binary', maxLength: 200 }).filter((t) => !t.includes('\n')),
    })
    fc.assert(
      fc.property(fc.array(line, { maxLength: 20 }), (lines) => {
        const output = lines.map((l) => `${l.arquivo}:${l.linha}:${l.trecho}`).join('\n')
        expect(outputFindings(rule('r'), output)).toEqual(
          lines.map((l) => ({
            regra: 'r',
            arquivo: l.arquivo,
            linha: l.linha,
            trecho: l.trecho.trim().slice(0, 160),
          })),
        )
      }),
    )
  })

  test('the lines rule flags only the file above the limit, with the total', () => {
    fc.assert(
      fc.property(fc.nat(500), fc.array(fc.tuple(path, fc.nat(1000)), { maxLength: 20 }), (limit, files) => {
        const r: ContractRule = { id: 'r', tipo: 'linhas', limite: limit, arquivos: ['*'], mensagem: 'm' }
        const findings = outputFindings(r, files.map(([a, n]) => `${a}:${n}`).join('\n'))
        expect(findings.map((x) => [x.arquivo, x.ocorrencias])).toEqual(
          files.filter(([, n]) => n > limit).map(([a, n]) => [a, n]),
        )
      }),
    )
  })
})
