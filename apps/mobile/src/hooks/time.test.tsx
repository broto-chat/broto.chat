import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { startAfter, startInterval, useAfter, useInterval } from './time'

let triggers = 0
function Screen() {
  useInterval(() => triggers++, 5, true, ['a'])
  useAfter(() => triggers++, 5, ['a'])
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

  test('without a time it stays idle, not even the start runs', async () => {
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

  test('a limpeza cancela', async () => {
    let times = 0
    startAfter(() => times++, 10)()
    await wait(25)
    expect(times).toBe(0)
  })
})

describe('ganchos de tempo', () => {
  test('nada roda durante o render', async () => {
    expect(renderToString(<Screen />)).toContain('ok')
    await wait(15)
    expect(triggers).toBe(0)
  })
})
