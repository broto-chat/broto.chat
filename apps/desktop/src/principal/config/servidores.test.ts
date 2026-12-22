import { describe, expect, test } from 'bun:test'
import { lembra, normaliza, servidoresConhecidos } from './servidores'

describe('app servers', () => {
  test('normalizes the typed address', () => {
    expect(normaliza(' broto.masp.digital/ ')).toBe('https://broto.masp.digital')
    expect(normaliza('localhost:3000')).toBe('http://localhost:3000')
    expect(normaliza('192.168.0.10:8080')).toBe('http://192.168.0.10:8080')
    expect(normaliza('http://casa.ts.net')).toBe('http://casa.ts.net')
  })

  test('the one used now goes to the front, without repeating, and the list has a limit', () => {
    expect(lembra(['https://a', 'https://b'], 'https://b')).toEqual(['https://b', 'https://a'])
    const muitos = ['1', '2', '3', '4', '5', '6'].map((n) => `https://${n}`)
    expect(lembra(muitos, 'https://novo')).toHaveLength(6)
    expect(lembra(muitos, 'https://novo')[0]).toBe('https://novo')
  })

  test('anyone already on an outside server sees it in the list', () => {
    expect(servidoresConhecidos({ modo: 'servidor', endereco: 'https://vps', servidores: [] })).toEqual([
      'https://vps',
    ])
    expect(
      servidoresConhecidos({ modo: 'local', endereco: 'https://vps', servidores: ['https://other'] }),
    ).toEqual(['https://other'])
  })
})
