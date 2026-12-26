import { describe, expect, test } from 'bun:test'
import { connectKeepingRefusal } from './reconnect'

type Machine = { token: string; recusada?: boolean }

const run = async (wasRefused: boolean, connect: () => Promise<void>) => {
  let saved: Machine = { token: 'old', recusada: wasRefused }
  const result = connectKeepingRefusal<Machine>(
    { token: 'new' },
    wasRefused,
    (m) => {
      saved = m
    },
    connect,
  )
  const error = await result.then(
    () => null,
    (e: Error) => e.message,
  )
  return { saved, error }
}

const fails = () => Promise.reject(new Error('no folder'))

describe('reconnecting a computer', () => {
  test('keeps the refusal when the connector does not open', async () => {
    expect(await run(true, fails)).toEqual({ saved: { token: 'new', recusada: true }, error: 'no folder' })
  })

  test('clears the refusal when the connector opens', async () => {
    expect(await run(true, async () => {})).toEqual({ saved: { token: 'new' }, error: null })
  })

  test('does not mark as refused a computer that was not', async () => {
    expect((await run(false, fails)).saved).toEqual({ token: 'new' })
  })
})
