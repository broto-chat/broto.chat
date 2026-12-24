import { describe, expect, test } from 'bun:test'
import { createClocks, endEverything } from './clocks'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('app clocks', () => {
  test('interval and wait run until stopped', async () => {
    const r = createClocks()
    let ticks = 0
    let after = 0
    r.aCada(() => ticks++, 5)
    r.depois(() => after++, 5)
    await wait(30)
    expect(ticks).toBeGreaterThan(1)
    expect(after).toBe(1)
  })

  test('stopping cancels what is left and nothing new starts afterwards', async () => {
    const r = createClocks()
    let times = 0
    r.aCada(() => times++, 5)
    r.depois(() => times++, 5)
    r.para()
    r.aCada(() => times++, 5)
    r.depois(() => times++, 5)
    await wait(30)
    expect(times).toBe(0)
  })
})

describe('closing the app', () => {
  test('stops the clocks first and closes each part, waiting for the slow ones', async () => {
    const r = createClocks()
    const order: string[] = []
    r.aCada(() => order.push('tique'), 5)
    await endEverything(r, [
      { encerra: () => order.push('motor') },
      { encerra: async () => order.push('apps') },
    ])
    await wait(20)
    expect(order).toEqual(['motor', 'apps'])
  })
})
