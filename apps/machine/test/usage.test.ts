import { describe, expect, test } from 'bun:test'
import { USAGE_WINDOW_MS, UsageRecord } from '../src/usage'

describe('screen usage', () => {
  test('records conversation, agent and time', () => {
    let t = 1000
    const r = new UsageRecord(() => t)
    r.register('ana', 'ana', 'c1')
    t = 2000
    r.register('ana', 'ana', 'c1')
    const u = r.usages('ana')
    expect(u.ultimo).toEqual({ conversaId: 'c1', agenteId: 'ana', em: 2000, acoes: 2 })
    expect(u.recentes).toHaveLength(1)
  })

  test('several conversations: the newest comes first', () => {
    let t = 0
    const r = new UsageRecord(() => t)
    r.register('ana', 'ana', 'c1')
    t = 5
    r.register('ana', 'ana', 'c2')
    expect(r.usages('ana').recentes.map((x) => x.conversaId)).toEqual(['c2', 'c1'])
    expect(r.usages('ana').ultimo?.em).toBe(5)
  })

  test('old usages leave the window, but the last one stays', () => {
    let t = 0
    const r = new UsageRecord(() => t)
    r.register('ana', 'ana', 'c1')
    t = USAGE_WINDOW_MS + 1
    const u = r.usages('ana')
    expect(u.recentes).toEqual([])
    expect(u.ultimo?.conversaId).toBe('c1')
  })

  test('separate screens and forgetting on shutdown', () => {
    const r = new UsageRecord()
    r.register('ana', 'ana', 'c1')
    expect(r.usages('bia').ultimo).toBeNull()
    r.forget('ana')
    expect(r.usages('ana').ultimo).toBeNull()
  })

  test('without a conversation it does not throw', () => {
    const r = new UsageRecord()
    expect(() => r.register('x', 'x', undefined)).not.toThrow()
    expect(r.usages('x').ultimo?.conversaId).toBeNull()
  })
})
