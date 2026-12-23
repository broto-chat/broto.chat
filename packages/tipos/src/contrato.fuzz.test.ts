import { describe, expect, test } from 'bun:test'
import fc from 'fast-check'
import {
  type Achado,
  achadosDaSaida,
  type Catraca,
  catracaInicial,
  comparaCatraca,
  contaAchados,
  desceCatraca,
  type RegraContrato,
  totalDaCatraca,
} from './contrato'

const NOMES_DO_OBJETO = [
  '__proto__',
  'constructor',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'length',
  'name',
]

const idDeRegra = fc.oneof(
  fc.stringMatching(/^[a-z0-9]{1,6}(-[a-z0-9]{1,4})?$/),
  fc.constantFrom('constructor', 'length'),
)
const arquivo = fc.oneof(
  { weight: 4, arbitrary: fc.stringMatching(/^[a-z]{1,6}(\/[a-z]{1,6})?\.ts$/) },
  { weight: 1, arbitrary: fc.constantFrom(...NOMES_DO_OBJETO) },
)
const porArquivo = fc.dictionary(arquivo, fc.integer({ min: 1, max: 40 }), { maxKeys: 5 })
const catraca = fc.dictionary(idDeRegra, porArquivo, { maxKeys: 4 })

const regra = (id: string): RegraContrato => ({ id, padrao: 'x', arquivos: ['*.ts'], mensagem: 'm' })

const achado = (regras: string[]) =>
  fc.record({
    regra: fc.constantFrom(...regras),
    arquivo,
    linha: fc.nat(),
    trecho: fc.string(),
    ocorrencias: fc.option(fc.integer({ min: 1, max: 9 }), { nil: undefined }),
  })

const regrasEAchados = fc
  .uniqueArray(idDeRegra, { minLength: 1, maxLength: 4 })
  .chain((ids) => fc.tuple(fc.constant(ids), fc.array(achado(ids), { maxLength: 30 })))

const valor = (c: Catraca, r: string, a: string) =>
  Object.hasOwn(c, r) && Object.hasOwn(c[r] as object, a) ? (c[r]?.[a] as number) : 0

const entradas = (c: Catraca) =>
  Object.entries(c).flatMap(([r, pa]) => Object.entries(pa).map(([a, n]) => ({ r, a, n })))

describe('contract ratchet fuzz', () => {
  test('countFindings sums each occurrence once, in the rule and in its file, in any order', () => {
    fc.assert(
      fc.property(regrasEAchados, ([ids, achados]) => {
        const c = contaAchados(ids.map(regra), achados)
        for (const id of ids) expect(Object.hasOwn(c, id)).toBe(true)
        const peso = (x: Achado) => x.ocorrencias ?? 1
        expect(totalDaCatraca(c)).toBe(achados.reduce((s, x) => s + peso(x), 0))
        for (const x of achados) {
          const esperado = achados
            .filter((y) => y.regra === x.regra && y.arquivo === x.arquivo)
            .reduce((s, y) => s + peso(y), 0)
          expect(valor(c, x.regra, x.arquivo)).toBe(esperado)
        }
        expect(contaAchados(ids.map(regra), [...achados].reverse())).toEqual(c)
      }),
    )
  })

  test('comparing the ratchet with itself finds no change', () => {
    fc.assert(
      fc.property(catraca, (c) => {
        expect(comparaCatraca(c, c)).toEqual({ piorou: [], melhorou: [] })
      }),
    )
  })

  test('what got worse from A to B is what got better from B to A', () => {
    fc.assert(
      fc.property(catraca, catraca, (a, b) => {
        const ida = comparaCatraca(a, b)
        const volta = comparaCatraca(b, a)
        const troca = volta.melhorou.map((m) => ({ ...m, antes: m.agora, agora: m.antes }))
        expect(ida.piorou).toEqual(troca)
      }),
    )
  })

  test('each change has the numbers of both ratchets and anything unchanged is left out', () => {
    fc.assert(
      fc.property(catraca, catraca, (a, b) => {
        const { piorou, melhorou } = comparaCatraca(a, b)
        for (const m of [...piorou, ...melhorou]) {
          expect(m.antes).toBe(valor(a, m.regra, m.arquivo))
          expect(m.agora).toBe(valor(b, m.regra, m.arquivo))
        }
        const pares = new Set([...entradas(a), ...entradas(b)].map(({ r, a: f }) => JSON.stringify([r, f])))
        const mudados = [...pares].filter((p) => {
          const [r, f] = JSON.parse(p) as [string, string]
          return valor(a, r, f) !== valor(b, r, f)
        })
        expect(piorou.length + melhorou.length).toBe(mudados.length)
      }),
    )
  })

  test('a new case in any file always shows up as worse', () => {
    fc.assert(
      fc.property(catraca, idDeRegra, arquivo, (guardada, r, f) => {
        const atual: Catraca = structuredClone(guardada)
        const daRegra = Object.hasOwn(atual, r) ? (atual[r] as Record<string, number>) : {}
        Object.defineProperty(daRegra, f, {
          value: valor(guardada, r, f) + 1,
          enumerable: true,
          writable: true,
        })
        Object.defineProperty(atual, r, { value: daRegra, enumerable: true, writable: true })
        const { piorou } = comparaCatraca(guardada, atual)
        expect(piorou).toContainEqual({
          regra: r,
          arquivo: f,
          antes: valor(guardada, r, f),
          agora: valor(guardada, r, f) + 1,
        })
      }),
    )
  })

  test('lowering the ratchet never raises it, stays below both and is idempotent', () => {
    fc.assert(
      fc.property(catraca, catraca, (guardada, atual) => {
        const ids = [...new Set([...Object.keys(guardada), ...Object.keys(atual)])]
        const regras = ids.map(regra)
        const d = desceCatraca(guardada, atual, regras)
        expect(Object.keys(d).sort()).toEqual([...ids].sort())
        for (const { r, a, n } of entradas(d)) {
          expect(n).toBeGreaterThan(0)
          expect(n).toBeLessThanOrEqual(valor(guardada, r, a))
          expect(n).toBeLessThanOrEqual(valor(atual, r, a))
        }
        expect(comparaCatraca(guardada, d).piorou).toEqual([])
        expect(desceCatraca(d, atual, regras)).toEqual(d)
      }),
    )
  })

  test('the initial ratchet keeps the same numbers, comes out equal in any order and returns equal from JSON', () => {
    fc.assert(
      fc.property(catraca, (c) => {
        const i = catracaInicial(c)
        expect(totalDaCatraca(i)).toBe(totalDaCatraca(c))
        expect(Object.keys(i).sort()).toEqual(Object.keys(c).sort())
        const aoContrario = Object.fromEntries(
          Object.entries(c)
            .reverse()
            .map(([r, pa]) => [r, Object.fromEntries(Object.entries(pa).reverse())]),
        )
        expect(JSON.stringify(catracaInicial(aoContrario))).toBe(JSON.stringify(i))
        for (const { r, a, n } of entradas(c)) expect(valor(i, r, a)).toBe(n)
        expect(comparaCatraca(c, JSON.parse(JSON.stringify(i)))).toEqual({ piorou: [], melhorou: [] })
      }),
    )
  })
})

describe('fuzz of reading the rules output', () => {
  const caminho = fc.stringMatching(/^[a-z0-9_.-]{1,10}(\/[a-z0-9_.-]{1,10}){0,2}$/)

  test('the git grep output comes back as the findings that generated it', () => {
    const linha = fc.record({
      arquivo: caminho,
      linha: fc.integer({ min: 1, max: 99_999 }),
      trecho: fc.string({ unit: 'binary', maxLength: 200 }).filter((t) => !t.includes('\n')),
    })
    fc.assert(
      fc.property(fc.array(linha, { maxLength: 20 }), (linhas) => {
        const saida = linhas.map((l) => `${l.arquivo}:${l.linha}:${l.trecho}`).join('\n')
        expect(achadosDaSaida(regra('r'), saida)).toEqual(
          linhas.map((l) => ({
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
      fc.property(
        fc.nat(500),
        fc.array(fc.tuple(caminho, fc.nat(1000)), { maxLength: 20 }),
        (limite, arquivos) => {
          const r: RegraContrato = { id: 'r', tipo: 'linhas', limite, arquivos: ['*'], mensagem: 'm' }
          const achados = achadosDaSaida(r, arquivos.map(([a, n]) => `${a}:${n}`).join('\n'))
          expect(achados.map((x) => [x.arquivo, x.ocorrencias])).toEqual(
            arquivos.filter(([, n]) => n > limite).map(([a, n]) => [a, n]),
          )
        },
      ),
    )
  })
})
