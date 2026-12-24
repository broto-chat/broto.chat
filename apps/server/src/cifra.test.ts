import { describe, expect, test } from 'bun:test'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { createCipher, masterSecret } from './cipher'

describe('cipher', () => {
  test('encrypts and decrypts back', async () => {
    const c = await createCipher('s1')
    expect(await c.decifra(await c.cifra('sk-abc'))).toBe('sk-abc')
  })

  test('the text does not appear in the encrypted value and the iv changes each time', async () => {
    const c = await createCipher('s1')
    const a = await c.cifra('sk-abc')
    const b = await c.cifra('sk-abc')
    expect(a).not.toContain('sk-abc')
    expect(a).not.toBe(b)
  })

  test('another secret does not decrypt', async () => {
    const a = await createCipher('s1')
    const b = await createCipher('s2')
    await expect(b.decifra(await a.cifra('x'))).rejects.toThrow()
  })

  test('tampered or malformed value fails', async () => {
    const c = await createCipher('s1')
    const [iv, dados] = (await c.cifra('x')).split('.')
    const alterado = `${iv}.${dados?.startsWith('A') ? 'B' : 'A'}${dados?.slice(1)}`
    await expect(c.decifra(alterado)).rejects.toThrow()
    await expect(c.decifra('semponto')).rejects.toThrow('malformed secret')
  })

  test('generated master secret is persisted with mode 0600', () => {
    const dir = temporaryFolder('broto-cifra-')
    const s = masterSecret(dir)
    expect(s.length).toBeGreaterThanOrEqual(32)
    expect(masterSecret(dir)).toBe(s)
    expect(readFileSync(join(dir, 'segredo'), 'utf8').trim()).toBe(s)
    expect(statSync(join(dir, 'segredo')).mode & 0o777).toBe(0o600)
    expect(masterSecret(dir, 'definido')).toBe('definido')
  })
})
