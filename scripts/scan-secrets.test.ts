import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { scanText } from './scan-secrets'

test('finds a private key and a GitHub token without returning the value', () => {
  const t = `a\n-----BEGIN ${'RSA PRIVATE KEY'}-----\nghp${'_'}${'x'.repeat(36)}`
  const a = scanText('f.txt', t)
  expect(a.map((x) => x.linha)).toEqual([2, 3])
  expect(JSON.stringify(a)).not.toContain('xxxx')
})

test('plain text passes', () => {
  expect(scanText('f.txt', 'const chave = process.env.X\nsk-curto')).toEqual([])
})

test('a fake AI key is only tolerated in a test file', () => {
  const key = `sk${'-'}ant-${'a'.repeat(40)}`
  expect(scanText('x.test.ts', key)).toEqual([])
  expect(scanText('x.ts', key).map((a) => a.regra)).toEqual(['AI key'])
  expect(scanText('x.test.ts', `ghp${'_'}${'x'.repeat(36)}`).map((a) => a.regra)).toEqual(['GitHub token'])
})

test('the scanner itself does not match the patterns it looks for', () => {
  const source = readFileSync(join(import.meta.dir, 'scan-secrets.ts'), 'utf8')
  expect(scanText('scripts/scan-secrets.ts', source)).toEqual([])
})
