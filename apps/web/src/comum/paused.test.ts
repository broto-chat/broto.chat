import { describe, expect, test } from 'bun:test'
import type { Run } from '@broto/types'
import { paused, rollbackWhen, willStart } from './paused'

const ex = (o: Partial<Run>) => ({ estado: 'queued', tentarEm: null, ...o }) as Run
const now = Date.UTC(2026, 11, 17, 22, 0)

describe('emPausa', () => {
  test('queued and waiting for its return time counts as paused', () => {
    expect(paused(ex({ tentarEm: now + 3 * 3_600_000 }), now)).toBe(true)
  })

  test('queued to start now, or running, is not paused', () => {
    expect(paused(ex({}), now)).toBe(false)
    expect(paused(ex({ tentarEm: now + 30_000 }), now)).toBe(false)
    expect(paused(ex({ estado: 'running', tentarEm: now + 3_600_000 }), now)).toBe(false)
  })

  test('only those queued with no later start time are about to start', () => {
    expect(willStart(ex({}), now)).toBe(true)
    expect(willStart(ex({ tentarEm: now + 3_600_000 }), now)).toBe(false)
    expect(willStart(ex({ estado: 'running' }), now)).toBe(false)
  })

  test('says when it returns, with the day when it is not today', () => {
    expect(rollbackWhen(ex({ tentarEm: now + 3_600_000 }), 'UTC', now)).toBe('back at 11:00 PM')
    expect(rollbackWhen(ex({ tentarEm: now + 3.5 * 3_600_000 }), 'UTC', now)).toBe(
      'back tomorrow at 01:30 AM',
    )
  })
})
