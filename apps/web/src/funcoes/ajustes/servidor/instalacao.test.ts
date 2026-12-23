import { describe, expect, test } from 'bun:test'
import { comandoDeInstalacao, dominioValido, limpaDominio } from './instalacao'

describe('guided installation', () => {
  test('correct domain builds the command with --dominio', () => {
    expect(comandoDeInstalacao('dominio', 'broto.suaempresa.com')).toBe(
      'curl -fsSL https://raw.githubusercontent.com/broto-chat/broto-chat/main/instalar.sh | sh -s -- --dominio broto.suaempresa.com',
    )
  })

  test('strips https, slash and uppercase', () => {
    expect(limpaDominio(' https://Broto.Exemplo.com/entrar ')).toBe('broto.exemplo.com')
    expect(comandoDeInstalacao('dominio', 'HTTPS://Broto.Exemplo.com/')).toContain(
      '--dominio broto.exemplo.com',
    )
  })

  test('wrong domain generates no command (nor injects shell)', () => {
    for (const d of ['', 'broto', 'a b.com', 'x.com; rm -rf /', '-x.com', 'x..com', '$(id).com'])
      expect(comandoDeInstalacao('dominio', d)).toBeNull()
    expect(dominioValido('broto.suaempresa.com')).toBe(true)
  })

  test('Tailscale needs no domain', () => {
    expect(comandoDeInstalacao('tailscale', '')).toEndWith('sh -s -- --tailscale')
  })
})
