import { describe, expect, test } from 'bun:test'
import '@/common/i18n'
import { linkReason, readPairingLink } from './link'

const B = `pc_${'a'.repeat(43)}`

describe('link de pareamento', () => {
  test('splits the address and the ticket', () => {
    expect(readPairingLink(`https://broto.exemplo.com/pair#bilhete=${B}`)).toEqual({
      base: 'https://broto.exemplo.com',
      bilhete: B,
    })
    expect(readPairingLink(` https://ex.com/time/pair/#bilhete=${B} `)?.base).toBe('https://ex.com/time')
  })

  test('the old address of the link still works', () => {
    expect(readPairingLink(`https://broto.exemplo.com/parear#bilhete=${B}`)).toEqual({
      base: 'https://broto.exemplo.com',
      bilhete: B,
    })
    expect(readPairingLink(`https://ex.com/time/parear/#bilhete=${B}`)?.base).toBe('https://ex.com/time')
  })

  test('http only on the home network', () => {
    expect(readPairingLink(`http://192.168.0.9:47821/pair#bilhete=${B}`)?.base).toBe(
      'http://192.168.0.9:47821',
    )
    expect(readPairingLink(`http://broto.exemplo.com/pair#bilhete=${B}`)).toBeNull()
    for (const matches of ['localhost', '127.0.0.1', 'mac.local', '10.0.0.2', '172.16.0.1', '172.31.9.9'])
      expect(readPairingLink(`http://${matches}:47821/pair#bilhete=${B}`)).not.toBeNull()
    for (const outside of ['172.32.0.1', '11.0.0.1', '192.169.0.1', 'local.exemplo.com'])
      expect(readPairingLink(`http://${outside}:47821/pair#bilhete=${B}`)).toBeNull()
  })

  test('the ticket comes in the fragment, which does not go to the server when the link is opened', () => {
    expect(readPairingLink(`https://ex.com/pair?bilhete=${B}`)).toBeNull()
  })

  test('refuses anything that is not the broto QR', () => {
    expect(readPairingLink('hello')).toBeNull()
    expect(readPairingLink(`https://ex.com/entrar#bilhete=${B}`)).toBeNull()
    expect(readPairingLink('https://ex.com/pair#bilhete=curto')).toBeNull()
    expect(readPairingLink(`javascript:alert(1)//pair#bilhete=${B}`)).toBeNull()
  })

  test('says why the link does not work', () => {
    expect(linkReason('hello')).toContain('not the QR link')
    expect(linkReason(`http://203.0.113.9:47821/pair#bilhete=${B}`)).toContain('HTTPS')
    expect(linkReason('https://broto.exemplo.com')).toContain('broto address')
    expect(linkReason('https://broto.exemplo.com/pair#bilhete=curto')).toContain('Generate another')
  })
})
