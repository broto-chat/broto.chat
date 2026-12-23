import { describe, expect, test } from 'bun:test'
import { comandoDeInstalacao, dominioValido, limpaDominio } from './instalacao'

describe('instalação guiada', () => {
  test('domínio certo monta o comando com --dominio', () => {
    expect(comandoDeInstalacao('dominio', 'broto.suaempresa.com')).toBe(
      'curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh -s -- --dominio broto.suaempresa.com',
    )
  })

  test('limpa https, barra e maiúsculas', () => {
    expect(limpaDominio(' https://Broto.Exemplo.com/entrar ')).toBe('broto.exemplo.com')
    expect(comandoDeInstalacao('dominio', 'HTTPS://Broto.Exemplo.com/')).toContain(
      '--dominio broto.exemplo.com',
    )
  })

  test('domínio errado não gera comando (nem injeta shell)', () => {
    for (const d of ['', 'broto', 'a b.com', 'x.com; rm -rf /', '-x.com', 'x..com', '$(id).com'])
      expect(comandoDeInstalacao('dominio', d)).toBeNull()
    expect(dominioValido('broto.suaempresa.com')).toBe(true)
  })

  test('Tailscale não precisa de domínio', () => {
    expect(comandoDeInstalacao('tailscale', '')).toEndWith('sh -s -- --tailscale')
  })
})
