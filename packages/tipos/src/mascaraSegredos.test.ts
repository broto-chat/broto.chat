import { describe, expect, test } from 'bun:test'
import { mascaraValores } from './mascaraSegredos'

const b64 = (s: string) => btoa(s)
const SEGREDO = 'ghp_SegredoDeMentira1234567890'

describe('mascaraValores', () => {
  test('troca o valor cru', () => {
    const esconde = mascaraValores([SEGREDO])
    expect(esconde(`token=${SEGREDO} fim`)).toBe('token=•••• fim')
  })

  test('valor curto demais não é trocado (evita esconder letras soltas)', () => {
    expect(mascaraValores(['abc'])('abc abc')).toBe('abc abc')
  })

  test('sem valores, devolve o texto igual', () => {
    expect(mascaraValores([])('qualquer coisa')).toBe('qualquer coisa')
  })

  test('valor que começa outro não deixa o resto do maior aparecer', () => {
    const esconde = mascaraValores(['abcd1234', 'abcd1234efgh5678'])
    const saida = esconde('a=abcd1234efgh5678')
    expect(saida).not.toContain('efgh5678')
    expect(saida).toBe('a=••••')
  })

  test('esconde o valor em base64, base64 de URL, percent-encoding e hex', () => {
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

  test('esconde o valor dentro de um base64 maior, em qualquer alinhamento (Basic auth)', () => {
    const esconde = mascaraValores([SEGREDO])
    for (const usuario of ['u', 'us', 'usr', 'pessoa']) {
      const cabecalho = b64(`${usuario}:${SEGREDO}`)
      const saida = esconde(`Authorization: Basic ${cabecalho}`)
      expect(saida).toContain('••••')
      expect(saida.length).toBeLessThan(`Authorization: Basic ${cabecalho}`.length - 24)
    }
  })

  test('senha curta dentro do Basic some em qualquer alinhamento (curl -v -u)', () => {
    for (const senha of ['s3nh4F0r', 'abcd', 'senha123']) {
      const esconde = mascaraValores([senha])
      for (const usuario of ['u', 'us', 'usr', 'pessoa']) {
        const saida = esconde(`> Authorization: Basic ${b64(`${usuario}:${senha}`)}`)
        expect(saida).toBe('> Authorization: Basic ••••')
      }
    }
  })

  test('Basic de outra credencial e a palavra Basic solta ficam como estão', () => {
    const esconde = mascaraValores(['s3nh4F0r'])
    const outro = `Authorization: Basic ${b64('usr:outra-senha')}`
    expect(esconde(outro)).toBe(outro)
    expect(esconde('Basic auth ligado')).toBe('Basic auth ligado')
    expect(esconde('Basic !!!')).toBe('Basic !!!')
  })

  test('esconde o valor em formulário com + no lugar de espaço', () => {
    const esconde = mascaraValores(['minha senha!'])
    expect(esconde('usuario=eu&password=minha+senha%21')).toBe('usuario=eu&password=••••')
    expect(mascaraValores(['pa+ss word'])('senha=pa%2Bss+word')).toBe('senha=••••')
  })

  test('esconde o valor com código de endereço em letras minúsculas', () => {
    const esconde = mascaraValores(['coração forte!'])
    expect(esconde('senha=cora%c3%a7%c3%a3o%20forte%21')).toBe('senha=••••')
    expect(esconde('senha=cora%c3%a7%c3%a3o+forte%21')).toBe('senha=••••')
  })

  test('esconde o valor com escape de JSON', () => {
    const valor = 'abc"def\\ghi1234'
    const esconde = mascaraValores([valor])
    expect(esconde(JSON.stringify({ v: valor }))).toBe('{"v":"••••"}')
  })

  test('acentos e emoji contam em UTF-8 no base64', () => {
    const valor = 'çãõ-segredo-🔑-longo'
    const bytes = new TextEncoder().encode(valor)
    const cod = btoa(String.fromCharCode(...bytes))
    expect(mascaraValores([valor])(cod)).toBe('••••')
  })
})
