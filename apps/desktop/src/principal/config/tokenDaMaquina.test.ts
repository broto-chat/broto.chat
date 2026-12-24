import { describe, expect, test } from 'bun:test'
import { abreToken, type CofreDoSistema, guardaToken, tokensForaDoCofre } from './tokenDaMaquina'

const proibido = () => {
  throw new Error('must not be called')
}
const semAcesso: CofreDoSistema = { disponivel: proibido, cifra: proibido, decifra: proibido }
const cofre: CofreDoSistema = {
  disponivel: () => true,
  cifra: (t) => `c(${t})`,
  decifra: (g) => g.slice(2, -1),
}

describe('computer token', () => {
  test('an ad-hoc app stores and reads it without touching the system vault', () => {
    const guardado = guardaToken('abc', true, semAcesso)
    expect(abreToken(guardado, semAcesso)).toBe('abc')
  })
  test('a signed app keeps it in the system vault', () => {
    expect(guardaToken('abc', false, cofre)).toBe('c(abc)')
    expect(abreToken('c(abc)', cofre)).toBe('abc')
  })
  test('old tokens leave the vault once', () => {
    const novas = tokensForaDoCofre([{ token: 'c(a)' }, { token: 'claro:b' }], cofre)
    expect(novas).toEqual([{ token: 'claro:a' }, { token: 'claro:b' }])
    expect(tokensForaDoCofre(novas, semAcesso)).toEqual(novas)
  })
  test('a refused vault keeps every token as it was and asks only once', () => {
    let pedidos = 0
    const negado = {
      ...cofre,
      decifra: () => {
        pedidos++
        throw new Error('denied')
      },
    }
    const antes = [{ token: 'c(a)' }, { token: 'c(b)' }]
    expect(tokensForaDoCofre(antes, negado)).toEqual(antes)
    expect(pedidos).toBe(1)
  })
})
