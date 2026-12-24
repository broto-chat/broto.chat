import { describe, expect, test } from 'bun:test'
import { createClocks, endEverything } from './clocks'

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('app clocks', () => {
  test('interval and wait run until stopped', async () => {
    const r = createClocks()
    let tiques = 0
    let depois = 0
    r.aCada(() => tiques++, 5)
    r.depois(() => depois++, 5)
    await espera(30)
    expect(tiques).toBeGreaterThan(1)
    expect(depois).toBe(1)
  })

  test('stopping cancels what is left and nothing new starts afterwards', async () => {
    const r = createClocks()
    let vezes = 0
    r.aCada(() => vezes++, 5)
    r.depois(() => vezes++, 5)
    r.para()
    r.aCada(() => vezes++, 5)
    r.depois(() => vezes++, 5)
    await espera(30)
    expect(vezes).toBe(0)
  })
})

describe('closing the app', () => {
  test('stops the clocks first and closes each part, waiting for the slow ones', async () => {
    const r = createClocks()
    const ordem: string[] = []
    r.aCada(() => ordem.push('tique'), 5)
    await endEverything(r, [
      { encerra: () => ordem.push('motor') },
      { encerra: async () => ordem.push('apps') },
    ])
    await espera(20)
    expect(ordem).toEqual(['motor', 'apps'])
  })
})
