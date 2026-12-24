import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '../../../../../packages/types/src/temporary'
import { migrateSecret, secretSource } from './secretSource'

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
  test('a stored secret is never replaced just because the vault is unavailable', () => {
    expect(secretSource({ ...base, temKeychain: true, cofreDisponivel: () => false })).toBe('keychain-ler')
  })
})

describe('migrateSecret', () => {
  test('a failure keeps the old secret recoverable and writes no new one', () => {
    const folder = temporaryFolder('secret-')
    const saved = join(folder, 'segredo.keychain')
    const file = join(folder, 'segredo')
    writeFileSync(saved, 'encrypted')
    expect(() =>
      migrateSecret(saved, file, () => {
        throw new Error('denied')
      }),
    ).toThrow('denied')
    expect(existsSync(file)).toBe(false)
    expect(readFileSync(saved, 'utf8')).toBe('encrypted')

    migrateSecret(saved, file, () => 'the-same-secret')
    expect(readFileSync(file, 'utf8')).toBe('the-same-secret')
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(readFileSync(`${saved}.migrado`, 'utf8')).toBe('encrypted')
  })
})
