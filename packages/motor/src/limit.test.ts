import { describe, expect, test } from 'bun:test'
import { ExhaustedTime, withLimit } from './limit'

const wait = (ms: number, s: AbortSignal) =>
  new Promise<string>((ok, inIn) => {
    const t = setTimeout(() => ok('ok'), ms)
    s.addEventListener('abort', () => {
      clearTimeout(t)
      inIn(new Error('abortou'))
    })
  })

describe('withLimit', () => {
  test('returns the result when it finishes in time', async () => {
    expect(await withLimit('x', 200, undefined, (s) => wait(5, s))).toBe('ok')
  })
  test('estoura o tempo, aborta o sinal e diz "timed out"', async () => {
    let signal: AbortSignal | undefined
    const r = withLimit('A ferramenta', 20, undefined, (s) => {
      signal = s
      return wait(1000, s)
    })
    await expect(r).rejects.toBeInstanceOf(ExhaustedTime)
    await expect(r).rejects.toThrow(/timed out/)
    expect(signal?.aborted).toBe(true)
  })
  test('when a person stops, the signal aborts and does not become a timeout', async () => {
    const parent = new AbortController()
    const r = withLimit('x', 1000, parent.signal, (s) => wait(1000, s))
    parent.abort()
    await expect(r).rejects.toThrow('abortou')
  })
  test('an already aborted signal enters aborted', async () => {
    const parent = new AbortController()
    parent.abort()
    let aborted = false
    await withLimit('x', 100, parent.signal, async (s) => {
      aborted = s.aborted
    })
    expect(aborted).toBe(true)
  })
})
