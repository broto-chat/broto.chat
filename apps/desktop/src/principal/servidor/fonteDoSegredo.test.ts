import { describe, expect, test } from 'bun:test'
import { fonteDoSegredo } from './fonteDoSegredo'

const base = { temArquivo: false, temKeychain: false, adhoc: false, cofreDisponivel: () => true }

describe('fonteDoSegredo', () => {
  test('an existing file wins over everything and does not touch the vault', () => {
    const cofre = () => {
      throw new Error('must not be called')
    }
    expect(fonteDoSegredo({ ...base, temArquivo: true, adhoc: true, cofreDisponivel: cofre })).toBe('arquivo')
  })
  test('ad-hoc never queries the system vault', () => {
    const cofre = () => {
      throw new Error('must not be called')
    }
    expect(fonteDoSegredo({ ...base, adhoc: true, cofreDisponivel: cofre })).toBe('servidor')
    expect(fonteDoSegredo({ ...base, adhoc: true, temKeychain: true, cofreDisponivel: cofre })).toBe('migrar')
  })
  test('a signed app uses the Keychain', () => {
    expect(fonteDoSegredo(base)).toBe('keychain-novo')
    expect(fonteDoSegredo({ ...base, temKeychain: true })).toBe('keychain-ler')
    expect(fonteDoSegredo({ ...base, cofreDisponivel: () => false })).toBe('indisponivel')
  })
})
