import { expect, test } from 'bun:test'
import { fraseDoAviso } from './rotinaAviso'

test('private repository asks to connect GitHub', () => {
  expect(fraseDoAviso('repositório privado: conecte o GitHub')).toBe(
    'Repositório privado: conecte o GitHub for this routine to run.',
  )
})

test('other reasons only get a capital initial and a period', () => {
  expect(fraseDoAviso('GitHub limited reads right now')).toBe('GitHub limited reads right now.')
  expect(fraseDoAviso('')).toBe('')
})

test('the English reason also asks to connect GitHub', () => {
  expect(fraseDoAviso('private repository: connect GitHub')).toBe(
    'Private repository: connect GitHub for this routine to run.',
  )
})
