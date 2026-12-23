import { describe, expect, test } from 'bun:test'
import { enderecoPermitido, textoDoCartao, validaCartao } from './cartao'

describe('endereço do botão de cartão', () => {
  test('aceita https e rota interna simples', () => {
    expect(enderecoPermitido('https://exemplo.com/a')).toBe(true)
    expect(enderecoPermitido('/conversas/abc')).toBe(true)
  })
  test('recusa controle e espaço que o navegador leria como endereço externo', () => {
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
  test('recusa segredo no endereço', () => {
    expect(enderecoPermitido(`https://x.com/?k=${'a1B2c3D4e5'.repeat(4)}`)).toBe(false)
    expect(enderecoPermitido('https://x.com/?token=abc')).toBe(false)
  })
  test('%09 é só texto, não controle', () => {
    expect(enderecoPermitido('/%09/x')).toBe(true)
  })
})

describe('texto e alvo do cartão', () => {
  test('JWT no endereço é recusado', () => {
    expect(enderecoPermitido(`/x?t=eyJ${'a'.repeat(10)}.${'b'.repeat(10)}.c`)).toBe(false)
  })
  test('texto do cartão: número e booleano viram texto, o resto vira vazio', () => {
    expect(textoDoCartao(12, 10)).toBe('12')
    expect(textoDoCartao(true, 10)).toBe('true')
    expect(textoDoCartao({ a: 1 }, 10)).toBe('')
    expect(textoDoCartao('abcdef', 3)).toBe('abc')
  })
  test('aprovar só leva id de aprovação; ver_na_tela só rota interna', () => {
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
