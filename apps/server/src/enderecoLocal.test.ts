import { describe, expect, test } from 'bun:test'
import { privateReleasedIp, rejectCloudAddress, rejectLocalAddress } from './localAddress'

const fechada = { redePrivada: false }
const aberta = { redePrivada: true }

describe('local account address (SSRF)', () => {
  test('by default only this machine counts', () => {
    for (const v of ['http://localhost:11434/v1', 'http://127.0.0.1:1234/v1', 'http://[::1]:8080/v1'])
      expect(rejectLocalAddress(v, fechada)).toBeNull()
    for (const v of ['http://10.0.0.5:11434/v1', 'http://192.168.1.2/v1', 'http://[fd00::1]/v1'])
      expect(rejectLocalAddress(v, fechada)).not.toBeNull()
  })

  test('private network only with the admin option', () => {
    for (const v of ['http://10.0.0.5:11434/v1', 'http://172.16.0.1/v1', 'http://192.168.1.2/v1'])
      expect(rejectLocalAddress(v, aberta)).toBeNull()
  })

  test('link-local and cloud metadata never count, even with the private network allowed', () => {
    for (const v of [
      'http://169.254.169.254/latest',
      'http://0.0.0.0:11434/v1',
      'http://[fe80::1]/v1',
      'http://[::]/v1',
    ])
      expect(rejectLocalAddress(v, aberta)).not.toBeNull()
  })

  test('IPv4 mapped in IPv6 counts by the inner IPv4', () => {
    expect(rejectLocalAddress('http://[::ffff:127.0.0.1]/v1', fechada)).toBeNull()
    expect(rejectLocalAddress('http://[::ffff:169.254.169.254]/v1', aberta)).not.toBeNull()
    expect(rejectLocalAddress('http://[::ffff:a9fe:a9fe]/v1', aberta)).not.toBeNull()
    expect(rejectLocalAddress('http://[::ffff:10.0.0.5]/v1', fechada)).not.toBeNull()
    expect(rejectLocalAddress('http://[::ffff:10.0.0.5]/v1', aberta)).toBeNull()
  })

  test('host name other than localhost is refused, even with the private network allowed', () => {
    for (const v of ['http://example.com/v1', 'http://ollama.lan:11434/v1', 'http://qualquer.localhost/v1'])
      expect(rejectLocalAddress(v, aberta)).not.toBeNull()
  })

  test('only http or https, without user and password', () => {
    for (const v of ['ftp://localhost/v1', 'http://eu:senha@localhost/v1', 'localhost:11434', 'lixo'])
      expect(rejectLocalAddress(v, aberta)).not.toBeNull()
  })
})

describe('OpenAI-compatible account address (SSRF)', () => {
  test('host name passes here and is checked after resolving', () => {
    expect(rejectCloudAddress('https://openrouter.ai/api/v1', fechada)).toBeNull()
  })

  test('reserved range that is not ordinary private is also internal', () => {
    expect(rejectCloudAddress('https://100.64.0.1/v1', aberta)).not.toBeNull()
    expect(rejectCloudAddress('https://169.254.169.254/v1', aberta)).not.toBeNull()
  })

  test('allowed private IP is only the literal private network IP', () => {
    expect(privateReleasedIp('https://10.0.0.5/v1')).toBe('10.0.0.5')
    expect(privateReleasedIp('https://127.0.0.1/v1')).toBeNull()
    expect(privateReleasedIp('https://openrouter.ai/v1')).toBeNull()
  })
})
