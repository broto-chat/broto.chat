import { describe, expect, test } from 'bun:test'
import {
  comandoDeInstalar,
  dominioValido,
  INSTALAR_SERVIDOR,
  instrucoesDeInstalar,
  limpaDominio,
} from './instalarServidor'

describe('step by step to install on the VPS', () => {
  test('each way of reaching the server builds its own command', () => {
    expect(comandoDeInstalar('tunel')).toMatchObject({ comando: INSTALAR_SERVIDOR })
    expect(comandoDeInstalar('tailscale')).toMatchObject({
      comando: `${INSTALAR_SERVIDOR} -s -- --tailscale`,
    })
    expect(comandoDeInstalar('dominio', ' https://Broto.Exemplo.com/entrar ')).toMatchObject({
      comando: `${INSTALAR_SERVIDOR} -s -- --dominio broto.exemplo.com`,
    })
  })

  test('an invalid domain does not become a command (nothing strange reaches the terminal)', () => {
    for (const d of ['', 'localhost', 'broto', 'a b.com', 'x.com; rm -rf /', '$(id).com', '-x.com', 'ex.123'])
      expect(comandoDeInstalar('dominio', d)).toHaveProperty('erro')
    expect(dominioValido('broto.minha-empresa.com.br')).toBe(true)
    expect(limpaDominio('http://a.b.com:8080/x')).toBe('a.b.com:8080')
    expect(dominioValido('a.b.com:8080')).toBe(false)
  })

  test('instructions for another person carry the before, the command and where to sign in', () => {
    const t = instrucoesDeInstalar('dominio', 'broto.exemplo.com')
    expect(t).toContain('an A record')
    expect(t).toContain('--dominio broto.exemplo.com')
    expect(t).toContain('Settings > Phone')
  })
})
