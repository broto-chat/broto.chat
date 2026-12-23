import { describe, expect, test } from 'bun:test'
import { matrizQr } from '../funcoes/ajustes/qr'
import { bilheteDoHash, contagem } from './parear'

const B = `pc_${'a'.repeat(43)}`

describe('pairing ticket', () => {
  test('reads from the hash, with or without #', () => {
    expect(bilheteDoHash(`#bilhete=${B}`)).toBe(B)
    expect(bilheteDoHash(`bilhete=${B}`)).toBe(B)
    expect(bilheteDoHash(`#x=1&bilhete=${B}`)).toBe(B)
  })
  test('no ticket, empty or badly formatted gives null', () => {
    expect(bilheteDoHash('')).toBeNull()
    expect(bilheteDoHash('#bilhete=')).toBeNull()
    expect(bilheteDoHash('#bilhete=abc')).toBeNull()
    expect(bilheteDoHash('#bilhete=%E0%A4%A')).toBeNull()
    expect(bilheteDoHash(`#bilhete=<script>${B}`)).toBeNull()
  })
  test('count', () => {
    expect(contagem(120)).toBe('2:00')
    expect(contagem(65)).toBe('1:05')
    expect(contagem(-3)).toBe('0:00')
  })
})

describe('QR', () => {
  test('size by version and finder patterns in the corners', () => {
    const m = matrizQr('oi')
    expect(m.length).toBe(21)
    expect(m[0]?.slice(0, 7).every(Boolean)).toBe(true)
    expect(m[3]?.[3]).toBe(true)
    expect(m[3]?.[17]).toBe(true)
    expect(m[17]?.[3]).toBe(true)
  })
  test('pairing address fits and huge text is rejected', () => {
    const url = `https://meu-mac.tailnet-1234.ts.net/parear#bilhete=${B}`
    expect(matrizQr(url).length).toBeGreaterThanOrEqual(41)
    expect(() => matrizQr('x'.repeat(300))).toThrow()
  })
  test('is deterministic', () => {
    expect(matrizQr('abc')).toEqual(matrizQr('abc'))
  })
})

import { perguntaDoPareamento } from './parear'

describe('pairing prompt (#1049)', () => {
  test('shows name and device', () => {
    const p = perguntaDoPareamento('Ana', 'Safari no iOS')
    expect(p.titulo).toBe('Sign in as Ana?')
    expect(p.detalhe).toContain('Safari no iOS')
  })
})
