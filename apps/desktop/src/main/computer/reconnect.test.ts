import { expect, test } from 'bun:test'
import { MACHINE_REFUSED_EXIT_CODE } from '@broto/types'
import { afterExit } from './reconnect'

test('access refused by the server: the app does not turn the machine back on', () => {
  expect(afterExit(MACHINE_REFUSED_EXIT_CODE)).toEqual({ refused: true, restartInMs: null })
})

test('any other exit: the app turns the machine back on in 10 seconds', () => {
  for (const code of [0, 1, 137, null])
    expect(afterExit(code)).toEqual({ refused: false, restartInMs: 10_000 })
})
