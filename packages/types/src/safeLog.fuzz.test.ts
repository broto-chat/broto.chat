import { describe, expect, test } from 'bun:test'
import fc from 'fast-check'
import { validate } from './cron'
import { argsWithoutSecret, describeError, redact, urlWithoutSecret } from './safeLog'

const token = fc.stringMatching(/^[A-Za-z0-9_-]{8,40}$/)
const password = fc.stringMatching(/^[0-9]{12,30}$/)
const user = fc.stringMatching(/^[a-z]{1,12}$/)

describe('safe log fuzz', () => {
  test('redact and describeError never break, with any text', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 2000 }), (text) => {
        expect(typeof redact(text)).toBe('string')
        expect(typeof describeError(text)).toBe('string')
        expect(typeof urlWithoutSecret(text)).toBe('string')
      }),
    )
  })

  test('a broto.chat token disappears anywhere in the text', () => {
    fc.assert(
      fc.property(fc.string(), token, fc.string(), (before, t, after) => {
        expect(redact(`${before}brt_${t}${after}`)).not.toContain(`brt_${t}`)
      }),
    )
  })

  test('an address password never reaches the log', () => {
    fc.assert(
      fc.property(user, password, (u, s) => {
        expect(urlWithoutSecret(`https://${u}:${s}@exemplo.com/caminho`)).not.toContain(s)
        expect(redact(`falhou postgres://${u}:${s}@banco:5432/app`)).not.toContain(s)
      }),
    )
  })

  test('a sensitive option value becomes hidden and the list keeps its size', () => {
    fc.assert(
      fc.property(fc.array(fc.string()), password, (rest, s) => {
        const output = argsWithoutSecret(['--token', s, ...rest])
        expect(output).toHaveLength(rest.length + 2)
        expect(output[1]).toBe('[oculto]')
      }),
    )
  })
})

describe('cron fuzz', () => {
  test('validate never breaks, with any text', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (expr) => {
        const r = validate(expr)
        expect(r === null || typeof r === 'string').toBe(true)
      }),
    )
  })

  test('accepts every expression of values within the limits', () => {
    const fields = fc.tuple(
      fc.integer({ min: 0, max: 59 }),
      fc.integer({ min: 0, max: 23 }),
      fc.integer({ min: 1, max: 31 }),
      fc.integer({ min: 1, max: 12 }),
      fc.integer({ min: 0, max: 6 }),
    )
    fc.assert(fc.property(fields, (c) => expect(validate(c.join(' '))).toBeNull()))
  })
})
