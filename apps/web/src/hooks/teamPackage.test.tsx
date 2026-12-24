import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import {
  startAfter,
  startInterval,
  startUntil,
  useAfter,
  useClock,
  useInterval,
  useUntil,
} from './teamPackage'

let triggers = 0
function Screen() {
  useInterval(() => triggers++, 5, true)
  useAfter(() => triggers++, 5, ['a'])
  useUntil(() => triggers++, 0)
  useClock()
  return <p>ok</p>
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('comecaIntervalo', () => {
  test('repeats and stops on cleanup', async () => {
    let times = 0
    const target = startInterval(() => times++, 10)
    await wait(35)
    target()
    const until = times
    expect(until).toBeGreaterThanOrEqual(2)
    await wait(25)
    expect(times).toBe(until)
  })

  test('immediate runs right at the start', () => {
    let times = 0
    startInterval(() => times++, 1000, true)()
    expect(times).toBe(1)
  })

  test('without a time it stays idle', async () => {
    let times = 0
    startInterval(() => times++, null, true)()
    await wait(15)
    expect(times).toBe(0)
  })
})

describe('comecaDepois', () => {
  test('runs once after the time', async () => {
    let times = 0
    startAfter(() => times++, 10)
    await wait(30)
    expect(times).toBe(1)
  })

  test('cleanup cancels', async () => {
    let times = 0
    startAfter(() => times++, 10)()
    startAfter(() => times++, null)()
    await wait(25)
    expect(times).toBe(0)
  })
})

describe('comecaAte', () => {
  test('fires at the set time, counted from now', async () => {
    let times = 0
    startUntil(() => times++, 1000, 990)
    await wait(30)
    expect(times).toBe(1)
  })

  test('a time already past fires right away, and cleanup cancels', async () => {
    let times = 0
    startUntil(() => times++, 1, 5000)
    startUntil(() => times++, 5000, 0)()
    startUntil(() => times++, null)()
    await wait(20)
    expect(times).toBe(1)
  })
})

describe('useIntervalo, useDepois e useAte', () => {
  test('do not fire during render', async () => {
    expect(renderToString(<Screen />)).toContain('ok')
    await wait(20)
    expect(triggers).toBe(0)
  })
})
