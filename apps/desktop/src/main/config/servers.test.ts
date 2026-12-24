import { describe, expect, test } from 'bun:test'
import { knownServers, normalize, remember } from './servers'

describe('app servers', () => {
  test('normalizes the typed address', () => {
    expect(normalize(' broto.masp.digital/ ')).toBe('https://broto.masp.digital')
    expect(normalize('localhost:3000')).toBe('http://localhost:3000')
    expect(normalize('192.168.0.10:8080')).toBe('http://192.168.0.10:8080')
    expect(normalize('http://casa.ts.net')).toBe('http://casa.ts.net')
  })

  test('the one used now goes to the front, without repeating, and the list has a limit', () => {
    expect(remember(['https://a', 'https://b'], 'https://b')).toEqual(['https://b', 'https://a'])
    const many = ['1', '2', '3', '4', '5', '6'].map((n) => `https://${n}`)
    expect(remember(many, 'https://novo')).toHaveLength(6)
    expect(remember(many, 'https://novo')[0]).toBe('https://novo')
  })

  test('anyone already on an outside server sees it in the list', () => {
    expect(knownServers({ modo: 'servidor', endereco: 'https://vps', servidores: [] })).toEqual([
      'https://vps',
    ])
    expect(knownServers({ modo: 'local', endereco: 'https://vps', servidores: ['https://other'] })).toEqual([
      'https://other',
    ])
  })
})
