import { expect, test } from 'bun:test'
import { validEmail } from './check'

test('validEmail accepts and refuses the same as the earlier check', () => {
  const cases: [string, boolean][] = [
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
  for (const [email, valid] of cases) expect(validEmail(email)).toBe(valid)
})

test('validEmail does not slow down on a long input', () => {
  const t0 = performance.now()
  validEmail(`!@!${'.'.repeat(50_000)}!`)
  expect(performance.now() - t0).toBeLessThan(100)
})
