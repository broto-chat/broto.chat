import { describe, expect, test } from 'bun:test'
import type { Run } from '@broto/types'
import { seenNow } from './now'

const ex = (id: string, state: Run['estado'], createdIn: number) =>
  ({ id, estado: state, criadoEm: createdIn }) as Run

describe('working now on Home', () => {
  test('running first, the queue after, and only 3 visible until asked for all', () => {
    const active = [
      ex('f1', 'queued', 1),
      ex('r2', 'running', 5),
      ex('r1', 'running', 2),
      ex('f2', 'queued', 3),
      ex('r3', 'running', 9),
    ]
    const short = seenNow(active, false)
    expect(short.lista.map((e) => e.id)).toEqual(['r1', 'r2', 'r3'])
    expect(short.escondidas).toBe(2)
    expect(short.naFila).toBe(2)
    expect(seenNow(active, true).lista.map((e) => e.id)).toEqual(['r1', 'r2', 'r3', 'f1', 'f2'])
  })
})
