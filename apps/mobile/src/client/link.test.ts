import { describe, expect, test } from 'bun:test'
import '@/common/i18n'
import { leLinkDePareamento, motivoDoLink } from './link'

const B = `pc_${'a'.repeat(43)}`

describe('link de pareamento', () => {
  test('splits the address and the ticket', () => {
    expect(leLinkDePareamento(`https://broto.exemplo.com/parear#bilhete=${B}`)).toEqual({
      base: 'https://broto.exemplo.com',
      bilhete: B,
    })
    expect(leLinkDePareamento(` https://ex.com/time/parear/#bilhete=${B} `)?.base).toBe('https://ex.com/time')
  })

  test('http only on the home network', () => {
    expect(leLinkDePareamento(`http://192.168.0.9:47821/parear#bilhete=${B}`)?.base).toBe(
      'http://192.168.0.9:47821',
    )
    expect(leLinkDePareamento(`http://broto.exemplo.com/parear#bilhete=${B}`)).toBeNull()
    for (const casa of ['localhost', '127.0.0.1', 'mac.local', '10.0.0.2', '172.16.0.1', '172.31.9.9'])
      expect(leLinkDePareamento(`http://${casa}:47821/parear#bilhete=${B}`)).not.toBeNull()
    for (const fora of ['172.32.0.1', '11.0.0.1', '192.169.0.1', 'local.exemplo.com'])
      expect(leLinkDePareamento(`http://${fora}:47821/parear#bilhete=${B}`)).toBeNull()
  })

  test('the ticket comes in the fragment, which does not go to the server when the link is opened', () => {
    expect(leLinkDePareamento(`https://ex.com/parear?bilhete=${B}`)).toBeNull()
  })

  test('refuses anything that is not the broto QR', () => {
    expect(leLinkDePareamento('hello')).toBeNull()
    expect(leLinkDePareamento(`https://ex.com/entrar#bilhete=${B}`)).toBeNull()
    expect(leLinkDePareamento('https://ex.com/parear#bilhete=curto')).toBeNull()
    expect(leLinkDePareamento(`javascript:alert(1)//parear#bilhete=${B}`)).toBeNull()
  })

  test('says why the link does not work', () => {
    expect(motivoDoLink('hello')).toContain('not the QR link')
    expect(motivoDoLink(`http://203.0.113.9:47821/parear#bilhete=${B}`)).toContain('HTTPS')
    expect(motivoDoLink('https://broto.exemplo.com')).toContain('broto address')
    expect(motivoDoLink('https://broto.exemplo.com/parear#bilhete=curto')).toContain('Generate another')
  })
})
