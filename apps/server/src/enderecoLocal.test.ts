import { describe, expect, test } from 'bun:test'
import { ipPrivadoLiberado, recusaEnderecoLocal, recusaEnderecoNuvem } from './enderecoLocal'

const fechada = { redePrivada: false }
const aberta = { redePrivada: true }

describe('endereço de conta local (SSRF)', () => {
  test('por padrão só vale esta máquina', () => {
    for (const v of ['http://localhost:11434/v1', 'http://127.0.0.1:1234/v1', 'http://[::1]:8080/v1'])
      expect(recusaEnderecoLocal(v, fechada)).toBeNull()
    for (const v of ['http://10.0.0.5:11434/v1', 'http://192.168.1.2/v1', 'http://[fd00::1]/v1'])
      expect(recusaEnderecoLocal(v, fechada)).not.toBeNull()
  })

  test('rede privada só com a opção do admin', () => {
    for (const v of ['http://10.0.0.5:11434/v1', 'http://172.16.0.1/v1', 'http://192.168.1.2/v1'])
      expect(recusaEnderecoLocal(v, aberta)).toBeNull()
  })

  test('link-local e metadados de nuvem nunca valem, nem com a rede privada liberada', () => {
    for (const v of [
      'http://169.254.169.254/latest',
      'http://0.0.0.0:11434/v1',
      'http://[fe80::1]/v1',
      'http://[::]/v1',
    ])
      expect(recusaEnderecoLocal(v, aberta)).not.toBeNull()
  })

  test('IPv4 mapeado em IPv6 vale pelo IPv4 de dentro', () => {
    expect(recusaEnderecoLocal('http://[::ffff:127.0.0.1]/v1', fechada)).toBeNull()
    expect(recusaEnderecoLocal('http://[::ffff:169.254.169.254]/v1', aberta)).not.toBeNull()
    expect(recusaEnderecoLocal('http://[::ffff:a9fe:a9fe]/v1', aberta)).not.toBeNull()
    expect(recusaEnderecoLocal('http://[::ffff:10.0.0.5]/v1', fechada)).not.toBeNull()
    expect(recusaEnderecoLocal('http://[::ffff:10.0.0.5]/v1', aberta)).toBeNull()
  })

  test('nome de host fora localhost é recusado, mesmo com a rede privada liberada', () => {
    for (const v of ['http://example.com/v1', 'http://ollama.lan:11434/v1', 'http://qualquer.localhost/v1'])
      expect(recusaEnderecoLocal(v, aberta)).not.toBeNull()
  })

  test('só http ou https, sem usuário e senha', () => {
    for (const v of ['ftp://localhost/v1', 'http://eu:senha@localhost/v1', 'localhost:11434', 'lixo'])
      expect(recusaEnderecoLocal(v, aberta)).not.toBeNull()
  })
})

describe('endereço de conta compatível com OpenAI (SSRF)', () => {
  test('nome de host passa aqui e é conferido depois de resolver', () => {
    expect(recusaEnderecoNuvem('https://openrouter.ai/api/v1', fechada)).toBeNull()
  })

  test('faixa reservada que não é privada comum também é interna', () => {
    expect(recusaEnderecoNuvem('https://100.64.0.1/v1', aberta)).not.toBeNull()
    expect(recusaEnderecoNuvem('https://169.254.169.254/v1', aberta)).not.toBeNull()
  })

  test('IP privado liberado é só o IP literal de rede privada', () => {
    expect(ipPrivadoLiberado('https://10.0.0.5/v1')).toBe('10.0.0.5')
    expect(ipPrivadoLiberado('https://127.0.0.1/v1')).toBeNull()
    expect(ipPrivadoLiberado('https://openrouter.ai/v1')).toBeNull()
  })
})
