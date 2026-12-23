import { describe, expect, test } from 'bun:test'
import { mascaraValores } from './mascaraSegredos'

const b64 = (s: string) => btoa(s)
const SEGREDO = 'ghp_SegredoDeMentira1234567890'

describe('mascaraValores', () => {
  test('replaces the raw value', () => {
    const esconde = mascaraValores([SEGREDO])
    expect(esconde(`token=${SEGREDO} fim`)).toBe('token=•••• fim')
  })

  test('a value that is too short is not replaced (avoids hiding loose letters)', () => {
    expect(mascaraValores(['abc'])('abc abc')).toBe('abc abc')
  })

  test('with no values, returns the same text', () => {
    expect(mascaraValores([])('qualquer coisa')).toBe('qualquer coisa')
  })

  test('a value that starts another does not leave the rest of the larger one visible', () => {
    const esconde = mascaraValores(['abcd1234', 'abcd1234efgh5678'])
    const saida = esconde('a=abcd1234efgh5678')
    expect(saida).not.toContain('efgh5678')
    expect(saida).toBe('a=••••')
  })

  test('hides the value in base64, URL base64, percent-encoding and hex', () => {
    const esconde = mascaraValores([SEGREDO])
    const hex = [...new TextEncoder().encode(SEGREDO)].map((b) => b.toString(16).padStart(2, '0')).join('')
    for (const forma of [
      b64(SEGREDO),
      b64(SEGREDO).replace(/=+$/, ''),
      b64(SEGREDO).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
      hex,
      hex.toUpperCase(),
    ])
      expect(esconde(`x ${forma} y`)).not.toContain(forma)
    const comEspaco = 'senha com espaço & símbolo!'
    expect(mascaraValores([comEspaco])(`q=${encodeURIComponent(comEspaco)}`)).toBe('q=••••')
  })

  test('hides the value inside a larger base64, at any alignment (Basic auth)', () => {
    const esconde = mascaraValores([SEGREDO])
    for (const usuario of ['u', 'us', 'usr', 'pessoa']) {
      const cabecalho = b64(`${usuario}:${SEGREDO}`)
      const saida = esconde(`Authorization: Basic ${cabecalho}`)
      expect(saida).toContain('••••')
      expect(saida.length).toBeLessThan(`Authorization: Basic ${cabecalho}`.length - 24)
    }
  })

  test('a short password inside Basic disappears at any alignment (curl -v -u)', () => {
    for (const senha of ['s3nh4F0r', 'abcd', 'senha123']) {
      const esconde = mascaraValores([senha])
      for (const usuario of ['u', 'us', 'usr', 'pessoa']) {
        const saida = esconde(`> Authorization: Basic ${b64(`${usuario}:${senha}`)}`)
        expect(saida).toBe('> Authorization: Basic ••••')
      }
    }
  })

  test('Basic of another credential and the loose word Basic stay as they are', () => {
    const esconde = mascaraValores(['s3nh4F0r'])
    const outro = `Authorization: Basic ${b64('usr:outra-senha')}`
    expect(esconde(outro)).toBe(outro)
    expect(esconde('Basic auth ligado')).toBe('Basic auth ligado')
    expect(esconde('Basic !!!')).toBe('Basic !!!')
  })

  test('hides the value in a form with + in place of a space', () => {
    const esconde = mascaraValores(['minha senha!'])
    expect(esconde('usuario=eu&password=minha+senha%21')).toBe('usuario=eu&password=••••')
    expect(mascaraValores(['pa+ss word'])('senha=pa%2Bss+word')).toBe('senha=••••')
  })

  test('hides the value with lowercase address escapes', () => {
    const esconde = mascaraValores(['coração forte!'])
    expect(esconde('senha=cora%c3%a7%c3%a3o%20forte%21')).toBe('senha=••••')
    expect(esconde('senha=cora%c3%a7%c3%a3o+forte%21')).toBe('senha=••••')
  })

  test('hides the value with JSON escape', () => {
    const valor = 'abc"def\\ghi1234'
    const esconde = mascaraValores([valor])
    expect(esconde(JSON.stringify({ v: valor }))).toBe('{"v":"••••"}')
  })

  test('accents and emoji count in UTF-8 in base64', () => {
    const valor = 'çãõ-segredo-🔑-longo'
    const bytes = new TextEncoder().encode(valor)
    const cod = btoa(String.fromCharCode(...bytes))
    expect(mascaraValores([valor])(cod)).toBe('••••')
  })
})
