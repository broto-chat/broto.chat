import { describe, expect, test } from 'bun:test'
import { matrizQr } from '../funcoes/ajustes/qr'
import { bilheteDoHash, contagem } from './parear'

const B = `pc_${'a'.repeat(43)}`

describe('bilhete do pareamento', () => {
  test('lê do hash, com ou sem #', () => {
    expect(bilheteDoHash(`#bilhete=${B}`)).toBe(B)
    expect(bilheteDoHash(`bilhete=${B}`)).toBe(B)
    expect(bilheteDoHash(`#x=1&bilhete=${B}`)).toBe(B)
  })
  test('sem bilhete, vazio ou fora do formato dá null', () => {
    expect(bilheteDoHash('')).toBeNull()
    expect(bilheteDoHash('#bilhete=')).toBeNull()
    expect(bilheteDoHash('#bilhete=abc')).toBeNull()
    expect(bilheteDoHash('#bilhete=%E0%A4%A')).toBeNull()
    expect(bilheteDoHash(`#bilhete=<script>${B}`)).toBeNull()
  })
  test('contagem', () => {
    expect(contagem(120)).toBe('2:00')
    expect(contagem(65)).toBe('1:05')
    expect(contagem(-3)).toBe('0:00')
  })
})

describe('QR', () => {
  test('tamanho pela versão e localizadores nos cantos', () => {
    const m = matrizQr('oi')
    expect(m.length).toBe(21)
    expect(m[0]?.slice(0, 7).every(Boolean)).toBe(true)
    expect(m[3]?.[3]).toBe(true)
    expect(m[3]?.[17]).toBe(true)
    expect(m[17]?.[3]).toBe(true)
  })
  test('endereço de pareamento cabe e texto enorme recusa', () => {
    const url = `https://meu-mac.tailnet-1234.ts.net/parear#bilhete=${B}`
    expect(matrizQr(url).length).toBeGreaterThanOrEqual(41)
    expect(() => matrizQr('x'.repeat(300))).toThrow()
  })
  test('é determinístico', () => {
    expect(matrizQr('abc')).toEqual(matrizQr('abc'))
  })
})

import { perguntaDoPareamento } from './parear'

describe('pergunta do pareamento (#1049)', () => {
  test('mostra nome e aparelho', () => {
    const p = perguntaDoPareamento('Ana', 'Safari no iOS')
    expect(p.titulo).toBe('Sign in as Ana?')
    expect(p.detalhe).toContain('Safari no iOS')
  })
})
