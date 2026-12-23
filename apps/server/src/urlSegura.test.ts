import { describe, expect, test } from 'bun:test'
import { urlInsegura } from './urlSegura'

describe('urlInsegura', () => {
  test('https and local machine are safe', () => {
    for (const u of [
      'https://broto.exemplo.com',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://[::1]:3000',
    ])
      expect(urlInsegura(u)).toBe(false)
  })
  test('tailnet is safe', () => {
    for (const u of ['http://100.101.2.3:3000', 'http://mac.tail1234.ts.net:3000'])
      expect(urlInsegura(u)).toBe(false)
  })
  test('only the CGNAT range 100.64.0.0/10 counts as tailnet', () => {
    for (const u of ['http://100.64.0.1', 'http://100.127.255.255']) expect(urlInsegura(u)).toBe(false)
    for (const u of ['http://100.63.255.255', 'http://100.128.0.1']) expect(urlInsegura(u)).toBe(true)
  })
  test('public http is unsafe', () => {
    for (const u of [
      'http://broto.exemplo.com',
      'http://8.8.8.8:3000',
      'http://100.10.2.3',
      'http://localhost.evil.com',
      'lixo',
    ])
      expect(urlInsegura(u)).toBe(true)
  })
})
