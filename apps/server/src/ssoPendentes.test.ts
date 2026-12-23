import { describe, expect, test } from 'bun:test'
import { Pendentes } from './sso'

describe('Pending (SSO state)', () => {
  const base = { workspaceId: 'w', verificador: 'v', nonce: 'n' }

  test('used only once', () => {
    const p = new Pendentes()
    const state = p.guarda(base)
    expect(p.pega(state)?.nonce).toBe('n')
    expect(p.pega(state)).toBeNull()
  })

  test('unknown or empty state does not pass', () => {
    const p = new Pendentes()
    p.guarda(base)
    expect(p.pega('')).toBeNull()
    expect(p.pega('inventado')).toBeNull()
  })

  test('expired state does not pass', () => {
    const p = new Pendentes()
    const state = p.guarda(base)
    const real = Date.now
    Date.now = () => real() + 11 * 60_000
    try {
      expect(p.pega(state)).toBeNull()
    } finally {
      Date.now = real
    }
  })

  test('states differ from each other', () => {
    const p = new Pendentes()
    expect(p.guarda(base)).not.toBe(p.guarda(base))
  })
})
