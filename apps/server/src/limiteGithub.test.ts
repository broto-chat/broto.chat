import { expect, test } from 'bun:test'
import { LimiteHora } from './limiteGithub'

test('past the cap at that hour, the trigger is refused; the next hour frees it', () => {
  const l = new LimiteHora(2)
  expect(l.tenta('r1', 0)).toBe(true)
  expect(l.tenta('r1', 1000)).toBe(true)
  expect(l.cortou('r1', 2000)).toBe(false)
  expect(l.tenta('r1', 2000)).toBe(false)
  expect(l.cortou('r1', 3000)).toBe(true)
  expect(l.tenta('r2', 3000)).toBe(true)
  expect(l.tenta('r1', 3_700_000)).toBe(true)
  expect(l.cortou('r1', 3_700_000)).toBe(false)
})
