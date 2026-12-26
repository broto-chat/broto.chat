import { describe, expect, test } from 'bun:test'
import { valueMask } from './secretMask'

const b64 = (s: string) => btoa(s)
const SECRET = 'ghp_SegredoDeMentira1234567890'

describe('valueMask', () => {
  test('replaces the raw value', () => {
    const hide = valueMask([SECRET])
    expect(hide(`token=${SECRET} fim`)).toBe('token=•••• fim')
  })

  test('a value that is too short is not replaced (avoids hiding loose letters)', () => {
    expect(valueMask(['abc'])('abc abc')).toBe('abc abc')
  })

  test('with no values, returns the same text', () => {
    expect(valueMask([])('qualquer coisa')).toBe('qualquer coisa')
  })

  test('a value that starts another does not leave the rest of the larger one visible', () => {
    const hide = valueMask(['abcd1234', 'abcd1234efgh5678'])
    const output = hide('a=abcd1234efgh5678')
    expect(output).not.toContain('efgh5678')
    expect(output).toBe('a=••••')
  })

  test('hides the value in base64, URL base64, percent-encoding and hex', () => {
    const hide = valueMask([SECRET])
    const hex = [...new TextEncoder().encode(SECRET)].map((b) => b.toString(16).padStart(2, '0')).join('')
    for (const shape of [
      b64(SECRET),
      b64(SECRET).replace(/=+$/, ''),
      b64(SECRET).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
      hex,
      hex.toUpperCase(),
    ])
      expect(hide(`x ${shape} y`)).not.toContain(shape)
    const withSpace = 'senha com espaço & símbolo!'
    expect(valueMask([withSpace])(`q=${encodeURIComponent(withSpace)}`)).toBe('q=••••')
  })

  test('hides the value inside a larger base64, at any alignment (Basic auth)', () => {
    const hide = valueMask([SECRET])
    for (const user of ['u', 'us', 'usr', 'pessoa']) {
      const header = b64(`${user}:${SECRET}`)
      const output = hide(`Authorization: Basic ${header}`)
      expect(output).toContain('••••')
      expect(output.length).toBeLessThan(`Authorization: Basic ${header}`.length - 24)
    }
  })

  test('a short password inside Basic disappears at any alignment (curl -v -u)', () => {
    for (const password of ['s3nh4F0r', 'abcd', 'senha123']) {
      const hide = valueMask([password])
      for (const user of ['u', 'us', 'usr', 'pessoa']) {
        const output = hide(`> Authorization: Basic ${b64(`${user}:${password}`)}`)
        expect(output).toBe('> Authorization: Basic ••••')
      }
    }
  })

  test('Basic of another credential and the loose word Basic stay as they are', () => {
    const hide = valueMask(['s3nh4F0r'])
    const other = `Authorization: Basic ${b64('usr:outra-senha')}`
    expect(hide(other)).toBe(other)
    expect(hide('Basic auth ligado')).toBe('Basic auth ligado')
    expect(hide('Basic !!!')).toBe('Basic !!!')
  })

  test('hides the value in a form with + in place of a space', () => {
    const hide = valueMask(['minha senha!'])
    expect(hide('usuario=eu&password=minha+senha%21')).toBe('usuario=eu&password=••••')
    expect(valueMask(['pa+ss word'])('senha=pa%2Bss+word')).toBe('senha=••••')
  })

  test('hides the value with lowercase address escapes', () => {
    const hide = valueMask(['coração forte!'])
    expect(hide('senha=cora%c3%a7%c3%a3o%20forte%21')).toBe('senha=••••')
    expect(hide('senha=cora%c3%a7%c3%a3o+forte%21')).toBe('senha=••••')
  })

  test('hides the value with JSON escape', () => {
    const value = 'abc"def\\ghi1234'
    const hide = valueMask([value])
    expect(hide(JSON.stringify({ v: value }))).toBe('{"v":"••••"}')
  })

  test('accents and emoji count in UTF-8 in base64', () => {
    const value = 'çãõ-segredo-🔑-longo'
    const bytes = new TextEncoder().encode(value)
    const code = btoa(String.fromCharCode(...bytes))
    expect(valueMask([value])(code)).toBe('••••')
  })

  for (const [name, value, shown] of [
    ['a single-line field', 'first-part\r\nsecond-part\n', 'first-partsecond-part'],
    ['a multi-line field', 'first-part\r\nsecond-part', 'first-part\nsecond-part'],
    ['running text', 'first-part\nsecond-part', 'first-part second-part'],
  ] as const)
    test(`value with line breaks in ${name}`, () => {
      expect(valueMask([value])(`key: ${shown}`)).toBe('key: ••••')
    })

  for (const [name, value, sent] of [
    ['removed', 'first part\nsecond part', 'first partsecond part'],
    ['sent as CRLF', 'first part\nsecond part', 'first part\r\nsecond part'],
  ] as const)
    test(`value with line breaks ${name} in an address`, () => {
      const hide = valueMask([value])
      expect(hide(`/a?key=${encodeURIComponent(sent)}`)).toBe('/a?key=••••')
      expect(hide(`/a?${new URLSearchParams({ key: sent })}`)).toBe('/a?key=••••')
    })
})
