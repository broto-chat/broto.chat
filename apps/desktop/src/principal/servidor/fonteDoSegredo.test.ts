import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { fonteDoSegredo, migraSegredo } from './fonteDoSegredo'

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
  test('a stored secret is never replaced just because the vault is unavailable', () => {
    expect(fonteDoSegredo({ ...base, temKeychain: true, cofreDisponivel: () => false })).toBe('keychain-ler')
  })
})

describe('migraSegredo', () => {
  test('a failure keeps the old secret recoverable and writes no new one', () => {
    const pasta = temporaryFolder('segredo-')
    const guardado = join(pasta, 'segredo.keychain')
    const arquivo = join(pasta, 'segredo')
    writeFileSync(guardado, 'cifrado')
    expect(() =>
      migraSegredo(guardado, arquivo, () => {
        throw new Error('denied')
      }),
    ).toThrow('denied')
    expect(existsSync(arquivo)).toBe(false)
    expect(readFileSync(guardado, 'utf8')).toBe('cifrado')

    migraSegredo(guardado, arquivo, () => 'o-mesmo-segredo')
    expect(readFileSync(arquivo, 'utf8')).toBe('o-mesmo-segredo')
    if (process.platform !== 'win32') expect(statSync(arquivo).mode & 0o777).toBe(0o600)
    expect(readFileSync(`${guardado}.migrado`, 'utf8')).toBe('cifrado')
  })
})
