import { expect, test } from 'bun:test'
import { MACHINE_REFUSED_EXIT_CODE } from '@broto/types'
import { afterExit, needsYou } from './reconnect'

test('access refused by the server: the app does not turn the machine back on', () => {
  expect(afterExit(MACHINE_REFUSED_EXIT_CODE)).toEqual({ refused: true, restartInMs: null })
})

test('any other exit: the app turns the machine back on in 10 seconds', () => {
  for (const code of [0, 1, 137, null])
    expect(afterExit(code)).toEqual({ refused: false, restartInMs: 10_000 })
})

const on = { ligada: true }
const refused = { ligada: true, recusada: true }

test('each refused workspace adds 1 to what needs you', () => {
  expect(needsYou([], true, [on])).toBe(0)
  expect(needsYou([], true, [on, refused, refused])).toBe(2)
  expect(needsYou([{ id: 'tela', estado: 'nao' }], true, [refused])).toBe(2)
})

test('a machine turned off by the person asks for nothing', () => {
  const off = { ligada: false, recusada: true }
  expect(needsYou([{ id: 'tela', estado: 'nao' }], false, [off])).toBe(0)
  expect(needsYou([], true, [on, off])).toBe(0)
})

test('optional permissions stay out of the count', () => {
  const optional = ['disco', 'microfone'].map((id) => ({ id, estado: 'nao' }))
  expect(needsYou(optional, true, [on])).toBe(0)
})
