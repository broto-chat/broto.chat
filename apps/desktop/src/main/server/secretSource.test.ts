import { describe, expect, test } from 'bun:test'
import { secretSource } from './secretSource'

const base = { temArquivo: false, temKeychain: false, adhoc: false, cofreDisponivel: () => true }

describe('fonteDoSegredo', () => {
  test('an existing file wins over everything and does not touch the vault', () => {
    const vault = () => {
      throw new Error('must not be called')
    }
    expect(secretSource({ ...base, temArquivo: true, adhoc: true, cofreDisponivel: vault })).toBe('arquivo')
  })
  test('ad-hoc never queries the system vault', () => {
    const vault = () => {
      throw new Error('must not be called')
    }
    expect(secretSource({ ...base, adhoc: true, cofreDisponivel: vault })).toBe('servidor')
    expect(secretSource({ ...base, adhoc: true, temKeychain: true, cofreDisponivel: vault })).toBe('migrar')
  })
  test('a signed app uses the Keychain', () => {
    expect(secretSource(base)).toBe('keychain-novo')
    expect(secretSource({ ...base, temKeychain: true })).toBe('keychain-ler')
    expect(secretSource({ ...base, cofreDisponivel: () => false })).toBe('indisponivel')
  })
})
