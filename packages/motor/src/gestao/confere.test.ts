import { expect, test } from 'bun:test'
import { emailValido } from './confere'

test('emailValido accepts and refuses the same as the earlier check', () => {
  const casos: [string, boolean][] = [
    ['ana@empresa.com', true],
    ['a@b.c', true],
    ['a@b.', false],
    ['a@.c', false],
    ['a@bc', false],
    ['@b.c', false],
    ['a@b@c.d', false],
    ['a b@c.d', false],
    ['a@b.c d', false],
    ['a@b..c', true],
    ['a@...', true],
    ['a@b.c.d', true],
    ['', false],
    ['a@', false],
    ['a\t@b.c', false],
    ['ana.maria+x@sub.empresa.com.br', true],
  ]
  for (const [email, valido] of casos) expect(emailValido(email)).toBe(valido)
})

test('emailValido does not slow down on a long input', () => {
  const t0 = performance.now()
  emailValido(`!@!${'.'.repeat(50_000)}!`)
  expect(performance.now() - t0).toBeLessThan(100)
})
