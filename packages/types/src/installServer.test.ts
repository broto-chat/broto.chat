import { describe, expect, test } from 'bun:test'
import {
  clearDomain,
  INSTALL_SERVER,
  installCommand,
  installInstructions,
  validDomain,
} from './installServer'

describe('step by step to install on the VPS', () => {
  test('each way of reaching the server builds its own command', () => {
    expect(installCommand('tunel')).toMatchObject({ comando: INSTALL_SERVER })
    expect(installCommand('tailscale')).toMatchObject({
      comando: `${INSTALL_SERVER} -s -- --tailscale`,
    })
    expect(installCommand('dominio', ' https://Broto.Exemplo.com/entrar ')).toMatchObject({
      comando: `${INSTALL_SERVER} -s -- --dominio broto.exemplo.com`,
    })
  })

  test('an invalid domain does not become a command (nothing strange reaches the terminal)', () => {
    for (const d of ['', 'localhost', 'broto', 'a b.com', 'x.com; rm -rf /', '$(id).com', '-x.com', 'ex.123'])
      expect(installCommand('dominio', d)).toHaveProperty('erro')
    expect(validDomain('broto.minha-empresa.com.br')).toBe(true)
    expect(clearDomain('http://a.b.com:8080/x')).toBe('a.b.com:8080')
    expect(validDomain('a.b.com:8080')).toBe(false)
  })

  test('instructions for another person carry the before, the command and where to sign in', () => {
    const t = installInstructions('dominio', 'broto.exemplo.com')
    expect(t).toContain('an A record')
    expect(t).toContain('--dominio broto.exemplo.com')
    expect(t).toContain('Settings > Where Broto runs')
  })
})
