import { describe, expect, test } from 'bun:test'
import {
  avisoTokens,
  esperaDoErro,
  mensagemDeErro,
  pedeCodigo,
  relogio,
  rotuloApagar,
  senhaTrocada,
  tempoDeEspera,
} from './contaSeguranca'

describe('password and 2FA in Account (#597)', () => {
  test('429 says how long to wait', () => {
    expect(mensagemDeErro({ status: 429, espera: 45 })).toBe('Too many attempts. Try again in 45 s.')
    expect(mensagemDeErro({ status: 429, espera: 125 })).toBe('Too many attempts. Try again in 3 min.')
    expect(mensagemDeErro({ status: 429 })).toBe('Too many attempts. Wait a bit and try again.')
    expect(tempoDeEspera(0.2)).toBe('1 s')
  })
  test('button countdown on 429', () => {
    expect(relogio(179)).toBe('2:59')
    expect(relogio(60)).toBe('1:00')
    expect(relogio(5.2)).toBe('0:06')
    expect(relogio(-3)).toBe('0:00')
    expect(esperaDoErro({ status: 429, espera: 180 })).toBe(180)
    expect(esperaDoErro({ status: 429 })).toBe(0)
    expect(esperaDoErro({ status: 401, espera: 30 })).toBe(0)
    expect(esperaDoErro(null)).toBe(0)
  })
  test('other errors use the server message', () => {
    expect(mensagemDeErro({ status: 403, message: 'Wrong password.' })).toBe('Wrong password.')
    expect(mensagemDeErro(null)).toBe('That did not work. Try again.')
  })
  test('only 401 with precisaCodigo clears the code', () => {
    expect(pedeCodigo({ status: 401, dados: { precisaCodigo: true } })).toBe(true)
    expect(pedeCodigo({ status: 403, dados: {} })).toBe(false)
    expect(pedeCodigo({ status: 429 })).toBe(false)
  })
  test('warning and label for the tokens', () => {
    expect(avisoTokens(0)).toBe('')
    expect(avisoTokens(1)).toBe('1 personal token stays valid after the change.')
    expect(avisoTokens(3)).toBe('3 personal tokens stay valid after the change.')
    expect(rotuloApagar(1)).toBe('Delete the token too')
    expect(rotuloApagar(3)).toBe('Delete the 3 tokens too')
  })
  test('message after changing', () => {
    expect(senhaTrocada({ tokensApagados: 0, tokensMantidos: 0 })).toBe('Password changed.')
    expect(senhaTrocada({ tokensApagados: 0, tokensMantidos: 2 })).toBe(
      'Password changed. 2 personal tokens stay valid.',
    )
    expect(senhaTrocada({ tokensApagados: 2, tokensMantidos: 0 })).toBe(
      'Password changed. 2 personal tokens deleted.',
    )
    expect(senhaTrocada({ tokensApagados: 1 })).toBe('Password changed. 1 personal token deleted.')
  })
})
