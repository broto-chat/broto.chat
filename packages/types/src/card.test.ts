import { describe, expect, test } from 'bun:test'
import { allowedAddress, cardText, validateCard } from './card'

describe('card button address', () => {
  test('accepts https and a simple internal route', () => {
    expect(allowedAddress('https://exemplo.com/a')).toBe(true)
    expect(allowedAddress('/conversas/abc')).toBe(true)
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
      expect(allowedAddress(a)).toBe(false)
  })
  test('refuses a secret in the address', () => {
    expect(allowedAddress(`https://x.com/?k=${'a1B2c3D4e5'.repeat(4)}`)).toBe(false)
    expect(allowedAddress('https://x.com/?token=abc')).toBe(false)
  })
  test('%09 is just text, not a control character', () => {
    expect(allowedAddress('/%09/x')).toBe(true)
  })
})

describe('card text and target', () => {
  test('a JWT in the address is refused', () => {
    expect(allowedAddress(`/x?t=eyJ${'a'.repeat(10)}.${'b'.repeat(10)}.c`)).toBe(false)
  })
  test('card text: number and boolean become text, the rest becomes empty', () => {
    expect(cardText(12, 10)).toBe('12')
    expect(cardText(true, 10)).toBe('true')
    expect(cardText({ a: 1 }, 10)).toBe('')
    expect(cardText('abcdef', 3)).toBe('abc')
  })
  test('approve only takes an approval id; see_on_screen only an internal route', () => {
    const card = (action: Record<string, unknown>) => ({
      tipo: 'resultado_tarefa',
      titulo: 'Feito',
      acoes: [{ rotulo: 'Ir', ...action }],
    })
    expect(validateCard(card({ acao: 'aprovar', alvo: 'apr-1' }), 'calculado').ok).toBe(true)
    expect(validateCard(card({ acao: 'aprovar', alvo: '/rota' }), 'calculado').ok).toBe(false)
    expect(validateCard(card({ acao: 'aprovar' }), 'calculado').ok).toBe(false)
    expect(validateCard(card({ acao: 'ver_na_tela', alvo: '/conversas' }), 'calculado').ok).toBe(true)
    expect(validateCard(card({ acao: 'ver_na_tela', alvo: 'https://x.com' }), 'calculado').ok).toBe(false)
  })
})
