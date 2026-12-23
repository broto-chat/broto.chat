import { describe, expect, test } from 'bun:test'
import { filtraPassos, instrucaoDosPassos, OCULTO } from './gravacao'

describe('recording secret filter', () => {
  test('a password field becomes hidden and sensitive', () => {
    const [p] = filtraPassos([{ tipo: 'digitar', alvo: 'Campo Senha', valor: 'abc12345', campo: 'password' }])
    expect(p?.valor).toBe(OCULTO)
    expect(p?.sensivel).toBe(true)
  })
  test('credential autofill', () => {
    const [p] = filtraPassos([
      { tipo: 'digitar', alvo: 'Campo', valor: 'x', autocompletar: 'current-password' },
    ])
    expect(p?.sensivel).toBe(true)
    expect(p?.valor).toBe(OCULTO)
  })
  test('token, key and card in the value', () => {
    const casos = [
      `sk-${'x'.repeat(24)}`,
      `ghp_${'a'.repeat(30)}`,
      '4111 1111 1111 1111',
      'x'.repeat(40),
      `eyJ${'a'.repeat(10)}.${'b'.repeat(10)}.${'c'.repeat(10)}`,
    ]
    for (const valor of casos) {
      const [p] = filtraPassos([{ tipo: 'digitar', alvo: 'Campo livre', valor }])
      expect(p?.valor).toBe(OCULTO)
      expect(p?.sensivel).toBe(true)
    }
  })
  test('a plain value passes and the order is 1..n', () => {
    const r = filtraPassos([
      { tipo: 'abrir', alvo: 'https://exemplo.com', valor: 'ignorado' },
      { tipo: 'digitar', alvo: 'Busca', valor: 'may report' },
    ])
    expect(r.map((p) => p.ordem)).toEqual([1, 2])
    expect(r[0]?.valor).toBeUndefined()
    expect(r[1]).toMatchObject({ valor: 'may report', sensivel: false })
  })
  test('an address with user and password loses the password', () => {
    const [p] = filtraPassos([{ tipo: 'abrir', alvo: 'https://u:segredo@exemplo.com/x' }])
    expect(p?.alvo).not.toContain('segredo')
  })
  test('clicking pay or send is sensitive', () => {
    expect(filtraPassos([{ tipo: 'clicar', alvo: 'Botão Pagar' }])[0]?.sensivel).toBe(true)
  })
  test('the instruction never carries a sensitive value', () => {
    const t = instrucaoDosPassos(
      filtraPassos([{ tipo: 'digitar', alvo: 'Senha', valor: 'hunter2hunter2', campo: 'password' }]),
    )
    expect(t).not.toContain('hunter2')
    expect(t).toContain('approval card')
  })

  test('a long key in the click or choose target disappears and marks sensitive', () => {
    const chave = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'
    for (const tipo of ['clicar', 'escolher', 'abrir'] as const) {
      const [p] = filtraPassos([{ tipo, alvo: `https://x/api?k=${chave}` }])
      expect(p?.alvo).toBe(OCULTO)
      expect(p?.sensivel).toBe(true)
    }
  })
  test('an address with user and password marks the step as sensitive', () => {
    const [p] = filtraPassos([{ tipo: 'abrir', alvo: 'https://usuario:senha@host.com/x' }])
    expect(p?.alvo).not.toContain('senha@')
    expect(p?.sensivel).toBe(true)
  })
})
