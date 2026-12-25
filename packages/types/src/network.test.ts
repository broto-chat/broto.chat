import { describe, expect, test } from 'bun:test'
import {
  checkDestination,
  ipVersion,
  metadataAddress,
  networkException,
  pastedException,
  type Resolve,
} from './network'

const resolve: Resolve = async (host) =>
  ({
    'meta.exemplo': ['169.254.169.254'],
    'ollama.exemplo': ['127.0.0.1'],
    'public.exemplo': ['93.184.216.34'],
  })[host] ?? []

describe('metadata addresses', () => {
  test.each([
    '169.254.169.254',
    '169.254.0.1',
    'fe80::1',
    'fd00:ec2::254',
    '::ffff:169.254.169.254',
    '64:ff9b::a9fe:a9fe',
    '100.100.100.200',
  ])('%s', (ip) => {
    expect(metadataAddress(ip)).toBe(true)
  })

  test.each(['127.0.0.1', '10.0.0.1', '::1', '8.8.8.8', 'fd12::1'])('not %s', (ip) => {
    expect(metadataAddress(ip)).toBe(false)
  })

  test('stay blocked even when excepted, by name or by address', async () => {
    const d = await checkDestination('http://meta.exemplo/', resolve, ['meta.exemplo'])
    expect(d.ok).toBe(false)
    expect((await checkDestination('http://169.254.169.254/', resolve, ['169.254.169.254'])).ok).toBe(false)
  })

  test('an exception opens the internal network and keeps the resolved address', async () => {
    expect(await checkDestination('http://ollama.exemplo:11434/', resolve, ['ollama.exemplo:11434'])).toEqual(
      { ok: true, enderecos: ['127.0.0.1'] },
    )
  })
})

describe('networkException', () => {
  test.each([
    [' LocalHost:11434 ', 'localhost:11434'],
    ['nas.lan', 'nas.lan'],
    ['10.0.0.5:80', '10.0.0.5:80'],
    ['::1', '::1'],
    ['[::1]:8080', '::1:8080'],
    ['127.1', '127.0.0.1'],
  ])('%s', (entry, expected) => {
    expect(networkException(entry)).toBe(expected)
  })

  test.each([
    '',
    'http://x.com',
    'a b',
    '*.lan',
    'x.com/path',
    'user@host',
    '169.254.169.254',
    '2852039166',
    '[fe80::1]:80',
  ])('refuses "%s"', (entry) => {
    expect(networkException(entry)).toBeNull()
  })
})

describe('pastedException', () => {
  test.each([
    ['http://localhost:11434/v1', 'localhost:11434'],
    [' HTTPS://NAS.lan/path?x=1#y ', 'nas.lan'],
    ['http://10.0.0.5:80/', '10.0.0.5:80'],
    ['http://[::1]:8080/v1', '[::1]:8080'],
    ['[::1]:11434', '[::1]:11434'],
    ['localhost:11434/v1', 'localhost:11434'],
  ])('keeps host and port of %s', (text, expected) => {
    expect(pastedException(text)).toBe(expected)
    expect(networkException(expected)).not.toBeNull()
  })

  test.each([
    '',
    'http://',
    'http://169.254.169.254/latest',
    'http://user:secret@host/',
    'ftp://host/file',
    'http://a b/',
    '*.lan',
  ])('refuses "%s"', (text) => {
    expect(pastedException(text)).toBeNull()
  })
})

test('ipVersion', () => {
  expect(['1.2.3.4', '::1', '::ffff:1.2.3.4', 'a.com', '256.1.1.1', 'gg::1'].map(ipVersion)).toEqual([
    4, 6, 6, 0, 0, 0,
  ])
})
