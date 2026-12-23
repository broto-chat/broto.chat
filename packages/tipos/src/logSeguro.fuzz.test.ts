import { describe, expect, test } from 'bun:test'
import fc from 'fast-check'
import { valida } from './cron'
import { argsSemSegredo, descreveErro, redige, urlSemSegredo } from './logSeguro'

const token = fc.stringMatching(/^[A-Za-z0-9_-]{8,40}$/)
const senha = fc.stringMatching(/^[0-9]{12,30}$/)
const usuario = fc.stringMatching(/^[a-z]{1,12}$/)

describe('safe log fuzz', () => {
  test('redact and describeError never break, with any text', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 2000 }), (texto) => {
        expect(typeof redige(texto)).toBe('string')
        expect(typeof descreveErro(texto)).toBe('string')
        expect(typeof urlSemSegredo(texto)).toBe('string')
      }),
    )
  })

  test('a broto.chat token disappears anywhere in the text', () => {
    fc.assert(
      fc.property(fc.string(), token, fc.string(), (antes, t, depois) => {
        expect(redige(`${antes}brt_${t}${depois}`)).not.toContain(`brt_${t}`)
      }),
    )
  })

  test('an address password never reaches the log', () => {
    fc.assert(
      fc.property(usuario, senha, (u, s) => {
        expect(urlSemSegredo(`https://${u}:${s}@exemplo.com/caminho`)).not.toContain(s)
        expect(redige(`falhou postgres://${u}:${s}@banco:5432/app`)).not.toContain(s)
      }),
    )
  })

  test('a sensitive option value becomes hidden and the list keeps its size', () => {
    fc.assert(
      fc.property(fc.array(fc.string()), senha, (resto, s) => {
        const saida = argsSemSegredo(['--token', s, ...resto])
        expect(saida).toHaveLength(resto.length + 2)
        expect(saida[1]).toBe('[oculto]')
      }),
    )
  })
})

describe('cron fuzz', () => {
  test('validate never breaks, with any text', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (expr) => {
        const r = valida(expr)
        expect(r === null || typeof r === 'string').toBe(true)
      }),
    )
  })

  test('accepts every expression of values within the limits', () => {
    const campos = fc.tuple(
      fc.integer({ min: 0, max: 59 }),
      fc.integer({ min: 0, max: 23 }),
      fc.integer({ min: 1, max: 31 }),
      fc.integer({ min: 1, max: 12 }),
      fc.integer({ min: 0, max: 6 }),
    )
    fc.assert(fc.property(campos, (c) => expect(valida(c.join(' '))).toBeNull()))
  })
})
