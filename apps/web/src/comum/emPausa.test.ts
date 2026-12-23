import { describe, expect, test } from 'bun:test'
import type { Execucao } from '@broto/tipos'
import { emPausa, quandoVolta, vaiComecar } from './emPausa'

const ex = (o: Partial<Execucao>) => ({ estado: 'queued', tentarEm: null, ...o }) as Execucao
const agora = Date.UTC(2026, 11, 17, 22, 0)

describe('emPausa', () => {
  test('queued and waiting for its return time counts as paused', () => {
    expect(emPausa(ex({ tentarEm: agora + 3 * 3_600_000 }), agora)).toBe(true)
  })

  test('queued to start now, or running, is not paused', () => {
    expect(emPausa(ex({}), agora)).toBe(false)
    expect(emPausa(ex({ tentarEm: agora + 30_000 }), agora)).toBe(false)
    expect(emPausa(ex({ estado: 'running', tentarEm: agora + 3_600_000 }), agora)).toBe(false)
  })

  test('only those queued with no later start time are about to start', () => {
    expect(vaiComecar(ex({}), agora)).toBe(true)
    expect(vaiComecar(ex({ tentarEm: agora + 3_600_000 }), agora)).toBe(false)
    expect(vaiComecar(ex({ estado: 'running' }), agora)).toBe(false)
  })

  test('says when it returns, with the day when it is not today', () => {
    expect(quandoVolta(ex({ tentarEm: agora + 3_600_000 }), 'UTC', agora)).toBe('back at 11:00 PM')
    expect(quandoVolta(ex({ tentarEm: agora + 3.5 * 3_600_000 }), 'UTC', agora)).toBe(
      'back tomorrow at 01:30 AM',
    )
  })
})
