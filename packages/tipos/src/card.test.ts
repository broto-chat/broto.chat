import { describe, expect, test } from 'bun:test'
import { enderecoPermitido, textoDoCartao, validaCartao } from './cartao'

describe('card button address', () => {
  test('accepts https and a simple internal route', () => {
    expect(enderecoPermitido('https://exemplo.com/a')).toBe(true)
    expect(enderecoPermitido('/conversas/abc')).toBe(true)
  })
  test('refuses control characters and spaces the browser would read as an external address', () => {
    for (const a of [
      '/\t/x.com',
      '/\n/x.com',
      '/\r/x.com',
      '/ /x.com',
      'https://x.com/\na',
      '//x.com',
      '/\\x.com',
    ])
      expect(enderecoPermitido(a)).toBe(false)
  })
  test('refuses a secret in the address', () => {
    expect(enderecoPermitido(`https://x.com/?k=${'a1B2c3D4e5'.repeat(4)}`)).toBe(false)
    expect(enderecoPermitido('https://x.com/?token=abc')).toBe(false)
  })
  test('%09 is just text, not a control character', () => {
    expect(enderecoPermitido('/%09/x')).toBe(true)
  })
})

describe('card text and target', () => {
  test('a JWT in the address is refused', () => {
    expect(enderecoPermitido(`/x?t=eyJ${'a'.repeat(10)}.${'b'.repeat(10)}.c`)).toBe(false)
  })
  test('card text: number and boolean become text, the rest becomes empty', () => {
    expect(textoDoCartao(12, 10)).toBe('12')
    expect(textoDoCartao(true, 10)).toBe('true')
    expect(textoDoCartao({ a: 1 }, 10)).toBe('')
    expect(textoDoCartao('abcdef', 3)).toBe('abc')
  })
  test('approve only takes an approval id; see_on_screen only an internal route', () => {
    const cartao = (acao: Record<string, unknown>) => ({
      tipo: 'resultado_tarefa',
      titulo: 'Feito',
      acoes: [{ rotulo: 'Ir', ...acao }],
    })
    expect(validaCartao(cartao({ acao: 'aprovar', alvo: 'apr-1' }), 'calculado').ok).toBe(true)
    expect(validaCartao(cartao({ acao: 'aprovar', alvo: '/rota' }), 'calculado').ok).toBe(false)
    expect(validaCartao(cartao({ acao: 'aprovar' }), 'calculado').ok).toBe(false)
    expect(validaCartao(cartao({ acao: 'ver_na_tela', alvo: '/conversas' }), 'calculado').ok).toBe(true)
    expect(validaCartao(cartao({ acao: 'ver_na_tela', alvo: 'https://x.com' }), 'calculado').ok).toBe(false)
  })
})
