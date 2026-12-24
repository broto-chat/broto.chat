import { describe, expect, test } from 'bun:test'
import { createPointer } from './pointer'

function build(extra = {}) {
  let t = 0
  const queues: { em: number; f: () => void }[] = []
  const touched: string[] = []
  const p = createPointer({
    toca: (r) => touched.push(r),
    chance: 1,
    jeito: 'segue-ponteiro',
    ocupado: () => false,
    brinca: true,
    agora: () => t,
    aleatorio: () => 0,
    set: (f, ms) => {
      const x = { em: t + ms, f }
      queues.push(x)
      return x
    },
    clear: (h) => {
      const i = queues.indexOf(h as never)
      if (i >= 0) queues.splice(i, 1)
    },
    ...extra,
  })
  const advance = (ms: number) => {
    t += ms
    for (const x of [...queues])
      if (x.em <= t) {
        queues.splice(queues.indexOf(x), 1)
        x.f()
      }
  }
  return { p, tocou: touched, avanca: advance }
}

describe('pointer on the card', () => {
  test('a 600 ms pause plays the mood; then nothing for 10 s', () => {
    const m = build()
    m.p.entra()
    m.avanca(500)
    expect(m.tocou).toEqual([])
    m.avanca(200)
    expect(m.tocou).toEqual(['segue-ponteiro'])
    m.p.sai()
    m.avanca(5000)
    m.p.entra()
    m.avanca(1000)
    expect(m.tocou.length).toBe(1)
    m.p.sai()
    m.avanca(10000)
    m.p.entra()
    m.avanca(700)
    expect(m.tocou.length).toBe(2)
  })

  test('chance 0 never reacts', () => {
    const m = build({ chance: 0, aleatorio: () => 0.5 })
    m.p.entra()
    m.avanca(2000)
    expect(m.tocou).toEqual([])
  })

  test('fast mouse: plays (or watches, if wary)', () => {
    const m = build()
    m.p.mexe(0, 0)
    m.avanca(100)
    m.p.mexe(400, 0)
    expect(m.tocou).toEqual(['brinca-ponteiro'])
    const v = build({ brinca: false })
    v.p.mexe(0, 0)
    v.avanca(100)
    v.p.mexe(400, 0)
    expect(v.tocou).toEqual(['vigia-ponteiro'])
  })

  test('rapido: false (list): a fast mouse does not react, the pause does', () => {
    const m = build({ rapido: false })
    m.p.entra()
    m.p.mexe(0, 0)
    m.avanca(100)
    m.p.mexe(400, 0)
    expect(m.tocou).toEqual([])
    m.avanca(600)
    expect(m.tocou).toEqual(['segue-ponteiro'])
  })

  test('busy agent and mouse insisting for 3 s: ignores, once', () => {
    const m = build({ ocupado: () => true })
    m.p.entra()
    m.avanca(2900)
    expect(m.tocou).toEqual([])
    m.avanca(200)
    expect(m.tocou).toEqual(['ignora-ponteiro'])
    m.avanca(10000)
    expect(m.tocou.length).toBe(1)
  })
})
