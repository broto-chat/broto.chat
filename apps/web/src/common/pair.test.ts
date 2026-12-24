import { describe, expect, test } from 'bun:test'
import { qrMatrix } from '../functions/settings/qr'
import { count, hashTicket } from './pair'

const B = `pc_${'a'.repeat(43)}`

describe('pairing ticket', () => {
  test('reads from the hash, with or without #', () => {
    expect(hashTicket(`#bilhete=${B}`)).toBe(B)
    expect(hashTicket(`bilhete=${B}`)).toBe(B)
    expect(hashTicket(`#x=1&bilhete=${B}`)).toBe(B)
  })
  test('no ticket, empty or badly formatted gives null', () => {
    expect(hashTicket('')).toBeNull()
    expect(hashTicket('#bilhete=')).toBeNull()
    expect(hashTicket('#bilhete=abc')).toBeNull()
    expect(hashTicket('#bilhete=%E0%A4%A')).toBeNull()
    expect(hashTicket(`#bilhete=<script>${B}`)).toBeNull()
  })
  test('count', () => {
    expect(count(120)).toBe('2:00')
    expect(count(65)).toBe('1:05')
    expect(count(-3)).toBe('0:00')
  })
})

describe('QR', () => {
  test('size by version and finder patterns in the corners', () => {
    const m = qrMatrix('oi')
    expect(m.length).toBe(21)
    expect(m[0]?.slice(0, 7).every(Boolean)).toBe(true)
    expect(m[3]?.[3]).toBe(true)
    expect(m[3]?.[17]).toBe(true)
    expect(m[17]?.[3]).toBe(true)
  })
  test('pairing address fits and huge text is rejected', () => {
    const url = `https://meu-mac.tailnet-1234.ts.net/parear#bilhete=${B}`
    expect(qrMatrix(url).length).toBeGreaterThanOrEqual(41)
    expect(() => qrMatrix('x'.repeat(300))).toThrow()
  })
  test('is deterministic', () => {
    expect(qrMatrix('abc')).toEqual(qrMatrix('abc'))
  })
})

import { pairingQuestion } from './pair'

describe('pairing prompt (#1049)', () => {
  test('shows name and device', () => {
    const p = pairingQuestion('Ana', 'Safari no iOS')
    expect(p.titulo).toBe('Sign in as Ana?')
    expect(p.detalhe).toContain('Safari no iOS')
  })
})
