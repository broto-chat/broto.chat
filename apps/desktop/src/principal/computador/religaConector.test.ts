import { expect, test } from 'bun:test'
import { MACHINE_REFUSED_EXIT_CODE } from '@broto/types'
import { depoisDeSair } from './religaConector'

test('access refused by the server: the app does not turn the machine back on', () => {
  expect(depoisDeSair(MACHINE_REFUSED_EXIT_CODE)).toEqual({ recusada: true, religaEm: null })
})

test('any other exit: the app turns the machine back on in 10 seconds', () => {
  for (const codigo of [0, 1, 137, null])
    expect(depoisDeSair(codigo)).toEqual({ recusada: false, religaEm: 10_000 })
})
