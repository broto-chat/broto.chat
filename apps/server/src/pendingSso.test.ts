import { describe, expect, test } from 'bun:test'
import { PendingStore } from './sso'

describe('Pending (SSO state)', () => {
  const base = { workspaceId: 'w', verificador: 'v', nonce: 'n' }

  test('used only once', () => {
    const p = new PendingStore()
    const state = p.save(base)
    expect(p.get(state)?.nonce).toBe('n')
    expect(p.get(state)).toBeNull()
  })

  test('unknown or empty state does not pass', () => {
    const p = new PendingStore()
    p.save(base)
    expect(p.get('')).toBeNull()
    expect(p.get('inventado')).toBeNull()
  })

  test('expired state does not pass', () => {
    const p = new PendingStore()
    const state = p.save(base)
    const real = Date.now
    Date.now = () => real() + 11 * 60_000
    try {
      expect(p.get(state)).toBeNull()
    } finally {
      Date.now = real
    }
  })

  test('states differ from each other', () => {
    const p = new PendingStore()
    expect(p.save(base)).not.toBe(p.save(base))
  })
})
